/* Reading handwriting with Claude (PLAN.md §19, milestone 89), from this device with its own key (src/lib/claude.ts),
   like the app's other device features; nothing goes through the vault. The strokes are drawn black on white into a
   picture (images left out: only what was written), which Claude transcribes. Used by the lasso's To text and by the
   reading kept in a sketch file so search can find its note. */
import { boundsOf, INK, inkKey, parseSketch, serializeSketch, type Stroke } from "../../shared/sketch.ts";
import { claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "./claude";

const SYSTEM = `You read handwriting from a picture of a note drawn with a stylus. Write out exactly what it says, in the language it's written in (often English or Hebrew, sometimes both), keeping its line breaks. Write maths in plain text (x^2, sqrt(x), a/b, ≤, ∫). Leave out drawings, arrows and doodles; don't describe anything or add a comment. If there's no writing in the picture, answer with nothing at all.`;

/** The written strokes (not images) as a JPEG, cropped to them with a margin, base64 without the data: prefix. */
export async function strokesPicture(strokes: Stroke[]): Promise<string | null> {
  const ink = strokes.filter((s) => !s.image && s.opacity == null); // the highlighter marks, it doesn't write
  const b = boundsOf(ink);
  if (!b) return null;
  const pad = 16, w = b.w + pad * 2, h = b.h + pad * 2;
  // at most 1568 px on the longer side (what Claude looks at without scaling down), at least 2 px a unit for small writing
  const k = Math.min(1568 / Math.max(w, h), Math.max(2, 600 / Math.max(w, h)));
  const markup = serializeSketch({ width: 1000, height: b.y + b.h + pad, strokes: ink.map((s) => ({ ...s, fill: s.fill === INK ? "#000000" : s.fill })) })
    .replace(/ mask="[^"]*"/g, "") // solid ink reads better than the pencil's grain
    .replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${b.x - pad} ${b.y - pad} ${w} ${h}" width="${Math.round(w * k)}" height="${Math.round(h * k)}"`);
  const url = URL.createObjectURL(new Blob([markup], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = Math.round(w * k);
    c.height = Math.round(h * k);
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** What the handwriting in these strokes says ("" when there's none). Needs this device's Claude key. */
export async function readHandwriting(strokes: Stroke[], signal?: AbortSignal): Promise<string> {
  if (!claudeKey()) throw new Error("Reading handwriting needs a Claude key on this device");
  const model = modelFor("handwriting");
  const [data, { client, Anthropic }] = await Promise.all([strokesPicture(strokes), claudeClient()]);
  if (!data) return "";
  try {
    const res = await client.messages.create({
      model,
      max_tokens: 2000,
      system: SYSTEM,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: [
        { type: "image", source: { type: "base64", media_type: "image/jpeg", data } },
        { type: "text", text: "What does it say?" },
      ] }],
    }, { signal });
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") return "";
    return res.content.map((c) => (c.type === "text" ? c.text : "")).join("").trim();
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}

/** Read a saved sketch and keep the reading in its file, if the file still has the same ink by then. Quiet: a
    failure leaves the sketch as it was (it's read again next time it's saved). */
export async function readSketchFile(path: string, read: (p: string) => string | undefined, write: (p: string, text: string) => void) {
  const before = parseSketch(read(path) ?? "");
  if (!before) return;
  const of = inkKey(before.strokes);
  if (before.reading?.of === of) return;
  if (!before.strokes.some((s) => !s.image)) return;
  const text = await readHandwriting(before.strokes).catch(() => null);
  if (text == null) return;
  const now = parseSketch(read(path) ?? "");
  if (!now || inkKey(now.strokes) !== of) return; // changed meanwhile
  write(path, serializeSketch({ ...now, reading: { text, of } }));
}
