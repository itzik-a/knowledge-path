/* Looking up a packaged food so its label needn't be typed (PLAN.md §15): Open Food Facts (free, no key; only the name or
   barcode searched for goes there), a photo of the label read by Claude, or Claude finding the product on the web. Both
   Claude routes go from this device with its own key (src/lib/claude.ts; never the vault), with the model chosen for
   Food lookup (Sonnet 5.5 by default). Each fills the My food sheet, to check before it's saved. */
import {
  LABEL_SYSTEM, WEB_SYSTEM, claudeNutrients, labelCheck, lastJson, offNutrients, productName, productPrompt, portionsOf,
  type ClaudeLabel, type OffProduct,
} from "../../shared/food-lookup.ts";
import { NUTRIENT_KEYS, type Nutrients } from "../../shared/nutrients.ts";
import { HAIKU, claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";

/** What a lookup fills the sheet with. */
export interface Found {
  name: string;
  per100: Nutrients;
  /** grams in a serving / the package, to offer as "one weighs" */
  serving?: number;
  pack?: number;
  /** where it's from, kept with the food */
  from: string;
  /** shown under the form: where it's from, what to check */
  note: string;
  warn?: string;
  usd?: number;
}

// ── Open Food Facts ──────────────────────────────────────────

const FIELDS = "code,product_name,product_name_he,product_name_en,brands,quantity,product_quantity,serving_quantity,serving_size,image_front_small_url,nutriments";
export const isBarcode = (q: string) => /^\d{8,14}$/.test(q.replace(/\s/g, ""));

/** A search result: enough to choose one by. */
export interface Hit { product: OffProduct; name: string; brand: string; per100: Nutrients }

async function offJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try { res = await fetch(url, { signal }); } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("Couldn't reach Open Food Facts: are you online?");
  }
  if (res.status === 429) throw new Error("Open Food Facts asks to wait a minute between many searches");
  if (!res.ok) throw new Error(`Open Food Facts answered with an error (${res.status})`);
  return await res.json() as T;
}

/** Products by name (Hebrew or English) or by barcode. */
export async function searchProducts(q: string, signal?: AbortSignal): Promise<Hit[]> {
  const text = q.trim();
  if (!text) return [];
  let products: OffProduct[];
  if (isBarcode(text)) {
    const p = await getProduct(text.replace(/\s/g, ""), signal);
    products = p ? [p] : [];
  } else {
    const r = await offJson<{ hits?: OffProduct[] }>(`https://search.openfoodfacts.org/search?q=${encodeURIComponent(text)}&page_size=20&fields=${FIELDS}`, signal);
    products = r.hits ?? [];
  }
  return products.map((p) => ({ product: p, name: productName(p, text), brand: p.quantity ?? "", per100: offNutrients(p.nutriments) }));
}

/** One product with its whole label, or null when Open Food Facts doesn't know the barcode. */
export async function getProduct(code: string, signal?: AbortSignal): Promise<OffProduct | null> {
  const r = await offJson<{ status?: number; product?: OffProduct }>(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=${FIELDS}`, signal);
  return r.status === 1 && r.product ? { ...r.product, code } : null;
}

/** A chosen result, with its whole label (the search gives only the main values). */
export async function foundFromOff(hit: Hit, query: string, signal?: AbortSignal): Promise<Found> {
  let p = hit.product;
  try { p = (await getProduct(p.code, signal)) ?? p; } catch (e) { if (signal?.aborted) throw e; /* the search's values will do */ }
  const per100 = offNutrients(p.nutriments);
  return {
    name: productName(p, query), per100, ...portionsOf(p),
    from: `Open Food Facts ${p.code}`,
    note: `From Open Food Facts (barcode ${p.code}), which anyone can edit: check it against the package.`,
    warn: labelCheck(per100),
  };
}

// ── Claude ───────────────────────────────────────────────────

/** A photo made small enough to send (and without its location: only the pixels are drawn), as base64 JPEG. */
async function photoData(file: File): Promise<string> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error("That file isn't a photo this browser can open"); });
  const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale);
  c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  if (!blob) throw new Error("Couldn't read that photo");
  const url = await new Promise<string>((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.onerror = () => j(fr.error); fr.readAsDataURL(blob); });
  return url.slice(url.indexOf(",") + 1);
}

function fromClaude(out: ClaudeLabel, fallbackName: string, from: string, note: string, usd: number): Found {
  if (out.cannot?.trim()) throw new Error(out.cannot.trim());
  const per100 = claudeNutrients(out.values);
  if (!Object.keys(per100).length) throw new Error("No values came back; try again");
  const serving = out.servingGrams && out.servingGrams > 0 ? out.servingGrams : undefined;
  return { name: out.name?.trim() || fallbackName, per100, serving, from, note, warn: labelCheck(per100), usd };
}

/** Claude reads the nutrition label in a photo. */
export async function readLabelPhoto(file: File, name: string, signal?: AbortSignal): Promise<Found> {
  const model = modelFor("food");
  const [data, { client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([
    photoData(file), claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod"),
  ]);
  const Label = z.object({
    cannot: z.string().nullable(),
    name: z.string().nullable(),
    servingGrams: z.number().nullable(),
    values: z.object(Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, z.number().nullable()])) as Record<(typeof NUTRIENT_KEYS)[number], ReturnType<ReturnType<typeof z.number>["nullable"]>>),
  });
  try {
    const res = await client.messages.parse({
      model,
      max_tokens: 3000,
      system: LABEL_SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Label) },
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
        { type: "text", text: "The nutrition label to read." },
      ] }],
    }, { signal });
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (!res.parsed_output) throw new Error("The label didn't come back whole; try again");
    return fromClaude(res.parsed_output as ClaudeLabel, name, "label photo", "Read from the photo by Claude: check the numbers against the label.", usd);
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Claude searches the web for the product's label. `onStep` gets what it's searching for. */
export async function findOnWeb(product: string, onStep: (s: string) => void, signal?: AbortSignal): Promise<Found> {
  const model = modelFor("food");
  const [{ client, Anthropic }, { z }] = await Promise.all([claudeClient(), import("zod")]);
  // dynamic filtering (the 2026 tools) needs Sonnet or Opus; Haiku gets the plain search
  const tools = model === HAIKU
    ? [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: 4 }]
    : [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 4 }, { type: "web_fetch_20260209" as const, name: "web_fetch" as const, max_uses: 3, max_content_tokens: 12000 }];
  const Answer = z.object({
    name: z.string().nullable().optional(),
    source: z.string().nullable().optional(),
    servingGrams: z.number().nullable().optional(),
    values: z.record(z.string(), z.number().nullable()).optional(),
    cannot: z.string().nullable().optional(),
  });
  type Param = Parameters<typeof client.messages.stream>[0];
  const messages: Param["messages"] = [{ role: "user", content: productPrompt(product) }];
  let usd = 0;
  try {
    for (let turn = 0; turn < 4; turn++) {
      const stream = client.messages.stream({ model, max_tokens: 4000, system: WEB_SYSTEM, output_config: { effort: "medium" }, tools, messages }, { signal });
      stream.on("contentBlock", (b) => {
        if (b.type !== "server_tool_use") return;
        const inp = b.input as { query?: string; url?: string };
        if (inp.query) onStep(`Searching “${inp.query}”`);
        else if (inp.url) onStep(`Reading ${inp.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}`);
      });
      const res = await stream.finalMessage();
      usd += recordSpend(model, res.usage);
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const parsed = Answer.safeParse(lastJson(text));
      if (!parsed.success) throw new Error("Claude didn't find a label it could give; try the product's full name");
      const a = parsed.data;
      const source = a.source?.trim() || "";
      const host = source.replace(/^https?:\/\/(www\.)?/, "").split("/")[0];
      return fromClaude(
        { name: a.name ?? null, servingGrams: a.servingGrams ?? null, values: (a.values ?? {}) as ClaudeLabel["values"], cannot: a.cannot ?? null },
        product, source || "the web",
        `Found on the web by Claude${host ? ` (${host})` : ""}: check it against the package.`, usd,
      );
    }
    throw new Error("The search took too long; try again");
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && /web[ _-]?(search|fetch)/i.test(e.message)) {
      return Promise.reject(new Error("Web search isn't on for this key's organisation: turn it on in the Claude Console's settings"));
    }
    throw claudeError(e, Anthropic);
  }
}
