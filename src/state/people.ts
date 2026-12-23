/* Claude profiles for people (PLAN.md §12, §21; the prompt is shared/profile.ts, putting it into the note
   shared/people.ts): asked from this device with its own Claude key, the model for "People's profiles" (Opus 5.5 by
   default), as a job (src/state/claudeJobs.ts) so the page can be left while it's written. When it's done the profile
   goes into the person's note (its frontmatter filled where empty, the body under anything already written), with
   Undo. Locked notes are never sent. */
import { profilePatch, withProfile, type Profile } from "../../shared/people.ts";
import { PROFILE_SYSTEM, profileContext, profilePrompt } from "../../shared/profile.ts";
import { noImages } from "../../shared/ask.ts";
import { isPrivate } from "../../shared/private.ts";
import { setBody, setFrontmatter, splitFrontmatter } from "../../shared/vault.ts";
import { claudeClient, claudeError, claudeKey, modelFor, modelName, recordSpend } from "../lib/claude";
import { confirmAsk } from "../lib/confirm";
import { openSheet } from "../lib/sheets";
import { docHref, go } from "../lib/route";
import { showToast } from "../lib/toast";
import { createPerson } from "./actions";
import { jobOf, runJob } from "./claudeJobs";
import { getIndex, readFile, writeFile } from "./store";

export const profileJob = (note: string) => `profile:${note}`;

const cost = () => {
  const m = modelFor("profile");
  const price = m.includes("opus") ? "roughly $0.15–0.30" : m.includes("sonnet") ? "roughly $0.08–0.15" : "a cent or two";
  return `One ${modelName(m)} request from this device, with its own key: about 5–8k words, ${price}. It takes a few minutes; you can leave the page meanwhile, but keep the app open.`;
};

/** Ask Claude to write a profile into a person's page, after saying what it costs. */
export async function askProfile(note: string): Promise<boolean> {
  const d = getIndex().docs.get(note);
  const c = readFile(note);
  if (!d || c == null) return false;
  if (isPrivate(c)) { showToast("Locked notes aren't sent to Claude"); return false; }
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return false; }
  if (jobOf(profileJob(note)) && !jobOf(profileJob(note))?.error) { showToast("A profile is already being written"); return false; }
  const ok = await confirmAsk({ title: `Write a profile of ${d.title}?`, body: `Claude writes who they were, their ideas and works, a comparison, for and against, and sources, linked to what's in your library. Anything already on the page stays, above it. ${cost()}`, ok: "Write it" });
  if (!ok) return false;
  start(note);
  return true;
}

/** From an author with no page: make the page and ask for a profile in one go (after the same confirm). */
export async function profileForAuthor(author: string, topics: string[]): Promise<void> {
  if (!claudeKey()) { openSheet({ kind: "claudeKey" }); return; }
  const ok = await confirmAsk({ title: `Write a profile of ${author}?`, body: `This makes a page for ${author} in People and has Claude write who they were, their ideas and works, a comparison, for and against, and sources, linked to what's in your library. ${cost()}`, ok: "Write it" });
  if (!ok) return;
  const path = createPerson(author, { topics });
  start(path);
  go(docHref(path));
}

function start(note: string) {
  runJob(profileJob(note), (progress, signal) => writeProfile(note, progress, signal));
}

/** The profile from Claude, then into the note. Throws with a message to show. */
async function writeProfile(note: string, progress: (chars: number) => void, signal: AbortSignal) {
  const ix = getIndex();
  const c = readFile(note);
  if (c == null) throw new Error("The page isn't here any more");
  if (isPrivate(c)) throw new Error("Locked notes aren't sent to Claude");
  const name = ix.docs.get(note)?.title ?? note;
  const model = modelFor("profile");
  const [{ client, Anthropic }, { zodOutputFormat }, { z }] = await Promise.all([claudeClient(), import("@anthropic-ai/sdk/helpers/zod"), import("zod")]);
  const Profiled = z.object({
    born: z.string().nullable(),
    died: z.string().nullable(),
    aliases: z.array(z.string()),
    role: z.string(),
    topics: z.array(z.string()),
    body: z.string(),
  });
  let out: Profile;
  try {
    let chars = 0;
    const stream = client.messages.stream({
      model,
      max_tokens: 20000,
      system: PROFILE_SYSTEM,
      output_config: { effort: "medium", format: zodOutputFormat(Profiled) },
      messages: [{ role: "user", content: profilePrompt(name, splitFrontmatter(c).body, profileContext(ix, note)) }],
    }, { signal });
    stream.on("text", (t) => { chars += t.length; progress(chars); });
    const res = await stream.finalMessage();
    recordSpend(model, res.usage);
    if (res.stop_reason === "refusal") throw new Error("Claude declined to write this one");
    if (res.stop_reason === "max_tokens") throw new Error("The profile came out too long; try again");
    if (!res.parsed_output) throw new Error("The profile didn't come back whole; try again");
    out = res.parsed_output;
  } catch (e) {
    if (signal.aborted) throw new Error("Stopped");
    throw claudeError(e, Anthropic);
  }
  // the note as it is now (it may have changed while Claude wrote)
  const now = readFile(note);
  if (now == null) throw new Error("The page was removed while Claude wrote");
  const { fm, body } = splitFrontmatter(now);
  const topics = getIndex().topics;
  const patch = profilePatch(fm, out, (id) => { const t = topics.get(id); return t ? `[[${t.name}]]` : undefined; });
  writeFile(note, setBody(setFrontmatter(now, patch), withProfile(body, noImages(out.body))));
  showToast(`The profile of ${name} is on the page`, { label: "Undo", run: () => writeFile(note, now) });
}
