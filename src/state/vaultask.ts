/* Ask the vault (PLAN.md §16, milestones 61–62): the loop with Claude on this device, with its own Claude key (the
   model chosen for "Ask the vault", Sonnet 5.5 by default). Claude calls the tools
   in shared/vaultask.ts (search, read, topic, backlinks; with "Also the web", web search too) until it answers, citing
   the passages it used. Threads stay on this device (IndexedDB, the last 50); one that may read locked notes is
   never stored. Save as note writes Notes/Asked/<question>.md; Add to note puts the answer in a note as a callout. */
import type Anthropic from "@anthropic-ai/sdk";
import {
  ASK_SYSTEM, ASK_TOOLS, answerOf, askCallout, askNoteBody, askNoteTitle, runTool, sharedTopics, titleOf,
  type AskAnswer, type AskCtx, type AskScope,
} from "../../shared/vaultask.ts";
import { linkNameOf } from "../../shared/mentions.ts";
import { setBody, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { HAIKU, claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";
import { notesLocked } from "../lib/notelock";
import { search } from "../lib/search";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { createNote } from "./actions";
import { getMeta, setMeta } from "./db";
import { getIndex, readFile, writeFile } from "./store";

export interface AskTurn {
  q: string;
  answer: AskAnswer;
  /** what Claude did on the way (searches, files read) */
  steps: string[];
  web: boolean;
  usd: number;
  model: string;
  /** a stop before the end (the length or the tool limit), said under the answer */
  note?: string;
  /** the note it was saved as */
  saved?: string;
}
export interface AskThread { id: string; at: string; scope: AskScope; turns: AskTurn[] }

const ROUNDS = 12; // requests in one answer (each may run several tools)
const TOOL_CALLS = 14; // vault tool calls in one answer; past that the tools say "answer now"

/** The earlier turns, compact: the question, then the answer with its [n] marks and what each number was. */
function historyOf(turns: AskTurn[]): Anthropic.MessageParam[] {
  return turns.flatMap((t): Anthropic.MessageParam[] => {
    const text = t.answer.parts.map((p) => p.text + p.cites.map((c) => ` [${c.n}]`).join("")).join("").trim();
    const src = t.answer.sources.map((s) => `[${s.n}] ${s.title} (${s.ref})`).join("\n");
    return [{ role: "user", content: t.q }, { role: "assistant", content: `${text || "(no answer)"}${src ? `\n\nSources:\n${src}` : ""}` }];
  });
}

function systemFor(scope: AskScope, web: boolean): string {
  const ix = getIndex();
  const topic = scope.topic ? ix.topics.get(scope.topic)?.name : undefined;
  return [
    ASK_SYSTEM,
    `Today is ${todayISO()}.`,
    topic ? `This question is limited to the topic “${topic}” and its subtopics: the tools only see those files.` : "",
    scope.locked ? "Locked (private) notes are included for this question." : "",
    web ? "Web search is on for this question." : "Web search is off: answer from the vault only.",
  ].filter(Boolean).join("\n\n");
}

export interface AskProgress {
  /** the answer so far, as it streams (text of the current round) */
  onText: (soFar: string) => void;
  onStep: (step: string) => void;
}

/** Ask one question (with the thread's earlier turns), from this device. */
export async function askVault(q: string, prior: AskTurn[], scope: AskScope, web: boolean, p: AskProgress, signal?: AbortSignal): Promise<AskTurn> {
  const { client, Anthropic } = await claudeClient();
  const model = modelFor("ask");
  const ix = getIndex();
  const ctx: AskCtx = { ix, scope, find: (query, limit) => search(ix, query, limit), read: readFile };
  const tools: Anthropic.ToolUnion[] = [...(ASK_TOOLS as unknown as Anthropic.Tool[])];
  if (web) tools.push(model === HAIKU
    ? { type: "web_search_20250305", name: "web_search", max_uses: 4 }
    : { type: "web_search_20260209", name: "web_search", max_uses: 4 });
  const messages: Anthropic.MessageParam[] = [...historyOf(prior), { role: "user", content: q }];
  const steps: string[] = [];
  const step = (s: string) => { steps.push(s); p.onStep(s); };
  let usd = 0;
  let calls = 0;
  try {
    for (let round = 0; round < ROUNDS; round++) {
      let text = "";
      p.onText("");
      const stream = client.messages.stream({
        model, max_tokens: 16000, system: systemFor(scope, web), tools, messages,
        output_config: { effort: "medium" }, cache_control: { type: "ephemeral" },
      }, { signal });
      stream.on("text", (t) => { text += t; p.onText(text); });
      stream.on("contentBlock", (b) => {
        if (b.type === "server_tool_use") {
          const inp = b.input as { query?: string };
          if (inp.query) step(`Searching the web for “${inp.query}”`);
        }
      });
      const res = await stream.finalMessage();
      usd += recordSpend(model, res.usage);
      if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
      if (res.stop_reason === "pause_turn") { messages.push({ role: "assistant", content: res.content }); continue; }
      if (res.stop_reason === "tool_use") {
        messages.push({ role: "assistant", content: res.content });
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const b of res.content) {
          if (b.type !== "tool_use") continue;
          if (++calls > TOOL_CALLS) {
            results.push({ type: "tool_result", tool_use_id: b.id, is_error: true, content: "That's enough looking: answer now from what you've found, and say what you couldn't check." });
            continue;
          }
          const out = runTool(ctx, b.name, b.input);
          step(out.step);
          results.push({ type: "tool_result", tool_use_id: b.id, content: out.content, ...(out.isError ? { is_error: true } : {}) });
        }
        messages.push({ role: "user", content: results });
        continue;
      }
      const answer = answerOf(res.content, (path) => { const d = ix.docs.get(path); return d ? titleOf(d) : undefined; });
      if (!answer.parts.some((x) => x.text.trim())) throw new Error("No answer came back; try again");
      const note = res.stop_reason === "max_tokens" ? "The answer was cut off at its length limit." : undefined;
      return { q, answer, steps, web, usd, model, note };
    }
    throw new Error("Claude kept looking without answering; try a narrower question");
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    if (e instanceof Anthropic.BadRequestError && web && /web[ _-]?search/i.test(e.message)) {
      throw new Error("Web search isn't on for this key's organisation: turn it on in the Claude Console's settings, or ask without the web");
    }
    throw claudeError(e, Anthropic);
  }
}

// ── threads on this device ─────────────────────────────────────

const KEY = "askThreads";
const KEEP = 50;

export async function loadThreads(): Promise<AskThread[]> {
  return ((await getMeta<AskThread[]>(KEY)) ?? []).filter((t) => t && Array.isArray(t.turns) && t.turns.length);
}

/** Keep a thread (first in the list); never one that may read locked notes. */
export async function saveThread(t: AskThread): Promise<AskThread[]> {
  const all = (await loadThreads()).filter((x) => x.id !== t.id);
  if (t.scope.locked) return all;
  const next = [t, ...all].slice(0, KEEP);
  await setMeta(KEY, next);
  return next;
}

export async function deleteThread(id: string): Promise<AskThread[]> {
  const next = (await loadThreads()).filter((x) => x.id !== id);
  await setMeta(KEY, next);
  return next;
}

export const newThreadId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ── keeping an answer ──────────────────────────────────────────

const linkName = (path: string) => linkNameOf(getIndex(), path);
/** It cites a locked note: what keeps it must be locked too. */
const citesLocked = (a: AskAnswer) => a.sources.some((s) => !s.web && getIndex().docs.get(s.ref)?.private);

/** Save as a note in Notes/Asked/, with the topics its sources share; returns its path. */
export function saveAskNote(t: AskTurn): string | undefined {
  if (citesLocked(t.answer) && notesLocked()) { showToast("This answer cites a locked note: open your locked notes first", { label: "Open", run: () => openSheet({ kind: "private" }) }); return undefined; }
  const path = createNote({
    // the tag in the text, as Bear has tags
    title: askNoteTitle(t.q), body: "#asked\n\n" + askNoteBody(t.q, t.answer, linkName), topics: sharedTopics(getIndex(), t.answer),
    folder: "Notes/Asked", private: citesLocked(t.answer),
  });
  return path;
}

/** Add the answer to a note as a callout (its footnotes renamed if the note has the same ones), with Undo. */
export function addAskToNote(path: string, t: AskTurn): boolean {
  const c = readFile(path);
  if (c == null) return false;
  const d = getIndex().docs.get(path);
  if (citesLocked(t.answer) && !d?.private) { showToast("This answer cites a locked note: add it to a locked note, or save it as one"); return false; }
  const body = splitFrontmatter(c).body;
  let call = askCallout(t.q, t.answer, linkName);
  if (/\[\^\w+\]/.test(body)) {
    const tag = Date.now().toString(36).slice(-4);
    call = call.replace(/\[\^(\d+)\]/g, `[^${tag}-$1]`);
  }
  writeFile(path, setBody(c, `${body.replace(/\s*$/, "")}\n\n${call}\n`));
  showToast(`Added to ${d ? titleOf(d) : "the note"}`, { label: "Undo", run: () => writeFile(path, c) });
  return true;
}
