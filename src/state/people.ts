/* Claude profiles for people (shared/people.ts has the request format): ask for one, see that it's being written or
   why it failed, cancel. The enricher writes the profile straight into the person's note and removes the request, so
   the page fills in when the vault syncs. Locked notes are never sent. */
import { PERSON_PREFIX, personRequestPath, type PersonRequest } from "../../shared/people.ts";
import { splitFrontmatter } from "../../shared/vault.ts";
import { confirmAsk } from "../lib/confirm";
import { docHref, go } from "../lib/route";
import { showToast } from "../lib/toast";
import { createPerson } from "./actions";
import { allRecords, getIndex, readFile, removeFile, useVault, writeFiles } from "./store";

const COST = "One Claude Opus request through the vault's GitHub Action: about 5–8k words of output, roughly $0.15–0.30. It arrives a minute or two after the vault syncs.";

/** The waiting (or failed) profile request for a person, if any. */
export function profileRequest(note: string): { path: string; error?: string } | undefined {
  for (const r of allRecords()) {
    if (r.deleted || !r.path.startsWith(PERSON_PREFIX)) continue;
    try {
      const q = JSON.parse(r.content) as PersonRequest;
      if (q.note === note) return { path: r.path, error: q.error };
    } catch { /* not ours */ }
  }
  return undefined;
}

/** The same, kept up to date (requests aren't in the index: it only parses notes). */
export function useProfileRequest(note: string) {
  useVault();
  return profileRequest(note);
}

/** Ask Claude to write a profile into a person's page, after saying what it costs. */
export async function askProfile(note: string): Promise<boolean> {
  const d = getIndex().docs.get(note);
  const c = readFile(note);
  if (!d || c == null) return false;
  if (splitFrontmatter(c).fm.private === true) { showToast("Locked notes aren't sent to Claude"); return false; }
  if (profileRequest(note)) { showToast("A profile is already being written"); return false; }
  const ok = await confirmAsk({ title: `Write a profile of ${d.title}?`, body: `Claude writes who they were, their ideas and works, a comparison, for and against, and sources, linked to what's in your library. Anything already on the page stays, above it. ${COST}`, ok: "Write it" });
  if (!ok) return false;
  send(note, d.title);
  return true;
}

function send(note: string, name: string) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const req: PersonRequest = { kind: "person", note, name, at: new Date().toISOString() };
  writeFiles([{ path: personRequestPath(id), content: JSON.stringify(req, null, 2) + "\n" }]);
  showToast("Asked Claude: the profile comes in a minute or two, once the vault syncs");
}

/** From an author with no page: make the page and ask for a profile in one go (after the same confirm). */
export async function profileForAuthor(author: string, topics: string[]): Promise<void> {
  const ok = await confirmAsk({ title: `Write a profile of ${author}?`, body: `This makes a page for ${author} in People and has Claude write who they were, their ideas and works, a comparison, for and against, and sources, linked to what's in your library. ${COST}`, ok: "Write it" });
  if (!ok) return;
  const path = createPerson(author, { topics });
  send(path, getIndex().docs.get(path)?.title ?? author);
  go(docHref(path));
}

/** Stop waiting for a profile (or dismiss a failed one). */
export function cancelProfile(req: string) { removeFile(req); }
