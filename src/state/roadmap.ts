/* Make a roadmap for a topic (PLAN.md §9, milestone 29; the prompt, context and files are shared/roadmap.ts): asked
   from this device with its own Claude key, the model for "Roadmaps" (Opus 5.5 by default, effort high), with web
   search so new titles are real, as a job (src/state/claudeJobs.ts) the page can be left during. The answers and the
   draft go to `.hub/roadmap/<topic>.json`, so every device shows the draft until it's made into the path or thrown away. */
import { lastJson } from "../../shared/food-lookup.ts";
import {
  makeRoadmap, prefsOf, roadmapContext, roadmapPath, roadmapPrompt, tidyDraft, ROADMAP_SYSTEM, type RoadmapFile, type RoadmapPrefs,
} from "../../shared/roadmap.ts";
import { canMakeCards } from "../../shared/cardmaker.ts";
import { parseStages, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { HAIKU, claudeClient, claudeError, claudeKey, modelFor, recordSpend } from "../lib/claude";
import { docHref, go, topicHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { toggleStep, topicLink } from "./actions";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, readFile, removeFiles, taken, useVault, writeFile, writeFiles } from "./store";

export const roadmapJob = (topicId: string) => `roadmap:${topicId}`;

/** The topic's roadmap file (answers, draft, the last one made), or an empty one. */
export function readRoadmap(topicId: string): RoadmapFile {
  const raw = readFile(roadmapPath(topicId));
  try {
    const o = raw ? (JSON.parse(raw) as RoadmapFile) : null;
    if (o && typeof o === "object") return { topic: topicId, prefs: o.prefs ? prefsOf(o.prefs) : undefined, draft: o.draft?.stages?.length ? o.draft : undefined, made: typeof o.made === "string" ? o.made : undefined };
  } catch { /* a broken file reads as none */ }
  return { topic: topicId };
}
export function useRoadmap(topicId: string): RoadmapFile {
  useVault();
  return readRoadmap(topicId);
}
const writeRoadmap = (f: RoadmapFile) => writeFile(roadmapPath(f.topic), JSON.stringify(f, null, 2) + "\n");

/** Ask Claude for a roadmap with these answers (kept for the topic at once). False without a key (the key sheet
   opens) or while one is being made. */
export function askRoadmap(topicId: string, prefs: RoadmapPrefs): boolean {
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  const had = jobOf(roadmapJob(topicId));
  if (had && !had.error) return false;
  const f = readRoadmap(topicId);
  if (JSON.stringify(f.prefs) !== JSON.stringify(prefs)) writeRoadmap({ ...f, prefs });
  return runJob(roadmapJob(topicId), (progress, signal) => plan(topicId, prefs, progress, signal));
}

async function plan(topicId: string, prefs: RoadmapPrefs, progress: (chars: number, note?: string) => void, signal: AbortSignal) {
  const ix = getIndex();
  const t = ix.topics.get(topicId);
  const ctx = roadmapContext(ix, topicId);
  if (!t || !ctx) throw new Error("The topic isn't here any more");
  const model = modelFor("roadmap");
  const [{ client, Anthropic }, { z }] = await Promise.all([claudeClient(), import("zod")]);
  // dynamic filtering (the 2026 tools) needs Sonnet or Opus; Haiku gets the plain search
  const tools = model === HAIKU
    ? [{ type: "web_search_20250305" as const, name: "web_search" as const, max_uses: 12 }]
    : [{ type: "web_search_20260209" as const, name: "web_search" as const, max_uses: 12 }, { type: "web_fetch_20260209" as const, name: "web_fetch" as const, max_uses: 6, max_content_tokens: 8000 }];
  const Step = z.object({
    kind: z.enum(["have", "new", "task"]),
    title: z.string(),
    author: z.string().nullish(),
    type: z.string().nullish(),
    url: z.string().nullish(),
    about: z.string().nullish(),
    what: z.string().nullish(),
  });
  const Answer = z.object({
    title: z.string(),
    description: z.string().nullish(),
    intro: z.string().nullish(),
    stages: z.array(z.object({ name: z.string(), weeks: z.number().nullish(), goal: z.string().nullish(), steps: z.array(Step) })),
  });
  type Param = Parameters<typeof client.messages.stream>[0];
  const messages: Param["messages"] = [{ role: "user", content: roadmapPrompt(ctx, t.name, prefs) }];
  let usd = 0, searches = 0, chars = 0;
  try {
    for (let turn = 0; turn < 6; turn++) {
      const stream = client.messages.stream({ model, max_tokens: 32000, system: ROADMAP_SYSTEM, output_config: { effort: "high" }, tools, messages }, { signal });
      stream.on("text", (x) => { chars += x.length; progress(chars); });
      stream.on("contentBlock", (b) => {
        if (b.type !== "server_tool_use") return;
        const inp = b.input as { query?: string; url?: string };
        if (inp.query) progress(chars, `Searching “${inp.query}”`);
        else if (inp.url) progress(chars, `Reading ${inp.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 50)}`);
      });
      const res = await stream.finalMessage();
      usd += recordSpend(model, res.usage);
      searches += res.usage.server_tool_use?.web_search_requests ?? 0;
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "refusal") throw new Error("Claude declined to plan this one");
      if (res.stop_reason === "max_tokens") throw new Error("The plan came out too long; try again");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const parsed = Answer.safeParse(lastJson(text));
      if (!parsed.success) throw new Error("The plan didn't come back whole; try again");
      const draft = tidyDraft(parsed.data, { at: new Date().toISOString(), model: res.model, usd, searches });
      if (!draft) throw new Error("The plan came back empty; try again");
      writeRoadmap({ ...readRoadmap(topicId), prefs, draft });
      return;
    }
    throw new Error("The searching took too long; try again");
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && /web[ _-]?(search|fetch)/i.test(e.message)) {
      throw new Error("Web search isn't on for this key's organisation: turn it on in the Claude Console's settings");
    }
    throw claudeError(e, Anthropic);
  }
}

const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Write the draft's ticked steps as the path and its new saved links (one write, Undo), and open the path. */
export function makeTheRoadmap(topicId: string, keep: Set<string>): string | null {
  const f = readRoadmap(topicId);
  if (!f.draft) return null;
  const file = roadmapPath(topicId);
  const before = readFile(file);
  const m = makeRoadmap(getIndex(), f.draft, keep, { topicRef: topicLink(topicId), today: todayISO(), taken });
  const { draft: _, ...rest } = f;
  writeFiles([...m.files, { path: file, content: JSON.stringify({ ...rest, made: m.path }, null, 2) + "\n" }]);
  go(docHref(m.path));
  const what = [m.created.length && `${plural(m.created.length, "new saved link")}`, m.linked && `${plural(m.linked, "step")} from the library`].filter(Boolean).join(", ");
  showToast(`Roadmap made${what ? `: ${what}` : ""}`, {
    label: "Undo",
    run: () => {
      removeFiles(m.files.map((x) => x.path));
      if (before != null) writeFile(file, before);
      go(topicHref(topicId));
    },
  });
  return m.path;
}

/** Throw the draft away (Undo puts it back). */
export function discardDraft(topicId: string) {
  const f = readRoadmap(topicId);
  if (!f.draft) return;
  const before = readFile(roadmapPath(topicId));
  const { draft: _, ...rest } = f;
  writeRoadmap(rest);
  showToast("Draft thrown away", { label: "Undo", run: () => { if (before != null) writeFile(roadmapPath(topicId), before); } });
}

/** Tick a study path's step; when that finishes a stage of a roadmap, say so and offer flashcards from it. */
export function tickPathStep(path: string, line: number) {
  const stageOf = (text: string | null | undefined) => {
    const { stages } = parseStages(splitFrontmatter(text ?? "").body);
    const i = stages.findIndex((s) => s.steps.some((x) => x.line === line));
    return i >= 0 ? { i, all: stages[i].steps.every((x) => x.done), title: stages[i].title, last: stages.every((s) => s.steps.every((x) => x.done)) } : null;
  };
  const before = stageOf(readFile(path));
  toggleStep(path, line);
  const after = stageOf(readFile(path));
  if (!before || !after || before.all || !after.all) return;
  const d = getIndex().docs.get(path);
  const name = after.title || `Stage ${after.i + 1}`;
  showToast(after.last ? `Roadmap done: the last stage was ${name}` : `Stage done: ${name}`,
    canMakeCards(d) ? { label: "Make flashcards", run: () => openSheet({ kind: "makeCards", path, stage: after.i }) } : undefined);
}
