/* The writing coach (PLAN.md §41, milestone 165): asked only on a tap, from this device with its own Claude key (the
   model for "Writing coach", Sonnet 5.5 by default), never for a locked page. Structured output per mode; the
   prompts and the file are shared/coach.ts. Rounds (my scores, Claude's answer, my accept / decline) are kept in
   `.hub/writing/feedback/<key>.json`. */
import {
  COACH_SYSTEM, FEEDBACK_DIR, MAX_EARLIER, RUBRICS, checkEarlier, cleanFeedback, coachPrompt, feedbackPath, readFeedback, toFix, writeFeedback,
  type CoachInput, type CoachKind, type CoachOut, type FeedbackFile, type Round,
} from "../../shared/coach.ts";
import { essayId } from "../../shared/essay.ts";
import { isPrivate, isSealed } from "../../shared/private.ts";
import { journalDate, setFrontmatter, splitFrontmatter, todayISO } from "../../shared/vault.ts";
import { claudeClient, claudeError, modelFor, recordSpend } from "../lib/claude";
import { allRecords, readFile, writeFile } from "./store";

const localStamp = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** The key a piece's feedback goes by, or undefined for a locked or missing page (`make`: give it an `id:` if it has none). */
export function coachKey(path: string, make = false): string | undefined {
  const c = readFile(path);
  if (c == null || isSealed(c) || isPrivate(c)) return undefined;
  const { fm } = splitFrontmatter(c);
  const day = journalDate(path);
  if (day) return `journal-${day}`;
  let id = essayId(fm);
  if (!id && make) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");
    writeFile(path, setFrontmatter(c, { id }));
  }
  return id;
}

export const feedbackOf = (key?: string): FeedbackFile | undefined => (key ? readFeedback(readFile(feedbackPath(key))) : undefined);

function addRound(key: string, kind: CoachKind, title: string, r: Round) {
  const f = feedbackOf(key) ?? { kind, title, rounds: [] };
  writeFile(feedbackPath(key), writeFeedback({ ...f, kind, title, rounds: [...f.rounds, r] }));
}

/** Accept or decline one of a round's priorities (again to undo). */
export function answerPriority(key: string, at: string, i: number, answer: "accept" | "decline") {
  const f = feedbackOf(key);
  const r = f?.rounds.find((x) => x.at === at);
  if (!f || r?.result?.mode !== "feedback") return;
  const p = r.result.out.priorities[i];
  if (!p) return;
  p.answer = p.answer === answer ? undefined : answer;
  writeFile(feedbackPath(key), writeFeedback(f));
}

/** Tick an accepted priority as rewritten (again to undo); the next round of feedback checks it. */
export function tickPriority(key: string, at: string, i: number) {
  const f = feedbackOf(key);
  const r = f?.rounds.find((x) => x.at === at);
  const p = r?.result?.mode === "feedback" ? r.result.out.priorities[i] : undefined;
  if (!f || !p) return;
  p.fixed = p.fixed ? undefined : todayISO();
  writeFile(feedbackPath(key), writeFeedback(f));
}

/** Every piece's feedback on this device. */
export const allFeedback = (): FeedbackFile[] => allRecords().filter((r) => !r.deleted && r.path.startsWith(FEEDBACK_DIR + "/")).flatMap((r) => { const f = readFeedback(r.content); return f ? [f] : []; });

/** Ask the coach. Kept as a round in the piece's file; returns it. */
export async function askCoach(path: string, input: Omit<CoachInput, "title" | "text"> & { title: string; text: string }, signal?: AbortSignal): Promise<{ round: Round; usd: number }> {
  const key = coachKey(path, true);
  if (!key) throw new Error("Locked pages never go to Claude");
  const model = modelFor("coach");
  const sent = input.mode === "feedback" ? toFix(feedbackOf(key)).slice(0, MAX_EARLIER) : [];
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([
    claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod"),
  ]);
  const quote = z.string().describe("a few words quoted from the piece, at most 15");
  const formats = {
    feedback: z.object({
      scores: z.array(z.object({ id: z.enum(RUBRICS[input.kind].map((c) => c.id) as [string, ...string[]]), score: z.number().int(), why: z.string() })),
      strength: z.string(),
      priorities: z.array(z.object({ where: quote, what: z.string(), why: z.string(), ask: z.string() })),
      earlier: z.array(z.object({ n: z.number().int(), fixed: z.boolean(), why: z.string() })).describe("one for each numbered earlier priority; empty when none were given"),
    }),
    reader: z.object({ understood: z.string(), lost: z.array(z.object({ where: quote, missing: z.string() })), expected: z.string() }),
    dig: z.object({ questions: z.array(z.object({ where: quote, question: z.string() })), rest: z.boolean() }),
    counter: z.object({ claim: z.string(), objections: z.array(z.object({ point: z.string(), reason: z.string() })), settle: z.string() }),
    example: z.object({ rewrite: z.string(), changes: z.array(z.string()) }),
  };
  try {
    const res = await client.messages.parse({
      model,
      max_tokens: 8000,
      system: COACH_SYSTEM,
      output_config: { effort: "medium", format: zodOutputFormat(formats[input.mode]) },
      messages: [{ role: "user", content: coachPrompt({ ...input, earlier: sent.map((t) => t.p) }) }],
    }, { signal });
    const usd = recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined this one");
    if (!res.parsed_output) throw new Error(res.stop_reason === "max_tokens" ? "The answer didn't fit; try again" : "The answer didn't come back whole; try again");
    const out = res.parsed_output;
    const result = (input.mode === "feedback"
      ? { mode: "feedback", out: cleanFeedback(input.kind, out as never) }
      : { mode: input.mode, out }) as CoachOut;
    const at = localStamp();
    const now = feedbackOf(key);
    if (sent.length && now && result.mode === "feedback") {
      const { file, earlier } = checkEarlier(now, sent, (out as { earlier?: { n: number; fixed: boolean; why: string }[] }).earlier ?? [], at);
      writeFile(feedbackPath(key), writeFeedback(file));
      result.out.earlier = earlier;
    }
    const round: Round = { at, model, self: input.mode === "feedback" ? input.self : undefined, result };
    addRound(key, input.kind, input.title, round);
    return { round, usd };
  } catch (e) {
    if (signal?.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
}
