/* Workout Path's gist, read for the import (PLAN.md §11, milestone 35) and written for the Garmin watch (37).
   The hub's vault token can't reach gists, so this is a classic token with the `gist` scope (Workout Path's own),
   pasted once per device and kept in localStorage `knowledgePath.watchGist` with the gist found for it; never in the
   vault or the code. The hub shares an origin with Workout Path (itzik-a.github.io), so in the same browser
   Workout Path's saved token (`workoutPath.gist`) can be offered; a Home Screen app has its own storage. */
import { useSyncExternalStore } from "react";
import { normalize, type AppState } from "./store";

const KEY = "knowledgePath.watchGist";
/** Workout Path's file in the gist: how the gist is found. */
export const WP_FILE = "workout-path.json";
const API = "https://api.github.com";
export const TOKEN_URL = "https://github.com/settings/tokens/new?scopes=gist&description=" + encodeURIComponent("Knowledge Hub · Training");

export interface GistCfg { token: string; gistId?: string; /** the gist's owner, for the raw address the watch reads */ owner?: string }

let cfg: GistCfg | null = load();
const listeners = new Set<() => void>();

function load(): GistCfg | null {
  try { const c = JSON.parse(localStorage.getItem(KEY) || "null") as GistCfg | null; return c && typeof c.token === "string" ? c : null; } catch { return null; }
}
function save(next: GistCfg | null) {
  cfg = next;
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); } catch { /* private mode: this visit only */ }
  listeners.forEach((l) => l());
}

export const getGist = () => cfg;
export const useGist = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, getGist);
export const forgetGist = () => save(null);

/** Workout Path's token, if Workout Path was used in this same browser. */
export function workoutPathToken(): string | undefined {
  try { const c = JSON.parse(localStorage.getItem("workoutPath.gist") || "null") as { token?: unknown } | null; return typeof c?.token === "string" ? c.token : undefined; } catch { return undefined; }
}

/** The raw address the watch app downloads its files from. */
export const watchAddress = (c: GistCfg | null = cfg) => (c?.gistId && c.owner ? `https://gist.githubusercontent.com/${c.owner}/${c.gistId}/raw/` : undefined);

export class GistError extends Error {}

async function gh<T>(path: string, init: RequestInit = {}, token = cfg?.token): Promise<{ data: T; res: Response }> {
  if (!token) throw new GistError("No gist token on this device yet.");
  let res: Response;
  try {
    res = await fetch(API + path, {
      ...init, cache: "no-store",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", ...(init.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch { throw new GistError("Couldn't reach GitHub. Check the connection and try again."); }
  if (!res.ok) {
    let msg = res.statusText;
    try { msg = ((await res.json()) as { message?: string }).message || msg; } catch { /* not JSON */ }
    const scopes = res.headers.get("x-oauth-scopes");
    if (res.status === 401) throw new GistError(`GitHub didn't accept the token ("${msg}"). It may have expired: paste a new one.`);
    if (res.status === 403 && scopes != null && !scopes.split(",").map((x) => x.trim()).includes("gist")) throw new GistError("That token can't use gists: make a classic token with the gist scope.");
    if (res.status === 403 || res.status === 429) throw new GistError(`GitHub asked to slow down ("${msg}"). Try again in a few minutes.`);
    throw new GistError(`GitHub said ${res.status}: ${msg}`);
  }
  return { data: (await res.json()) as T, res };
}

interface GistFile { content?: string; truncated?: boolean; raw_url?: string }
export interface Gist { id: string; owner?: { login: string }; files: Record<string, GistFile | undefined> }

/** Find Workout Path's gist with this token (by its file name) and keep the token and the gist for this device. */
export async function connectGist(token: string): Promise<GistCfg> {
  token = token.trim();
  for (let page = 1; page <= 10; page++) {
    const { data } = await gh<Gist[]>(`/gists?per_page=100&page=${page}`, {}, token);
    const hit = data.find((g) => g.files[WP_FILE]);
    if (hit) { const c = { token, gistId: hit.id, owner: hit.owner?.login }; save(c); return c; }
    if (data.length < 100) break;
  }
  throw new GistError(`No gist with ${WP_FILE} on that GitHub account. Is it the token Workout Path uses?`);
}

/** The whole gist (every file's text, a truncated one fetched from its raw address). */
export async function readGist(): Promise<Gist> {
  if (!cfg?.gistId) throw new GistError("No gist on this device yet.");
  const { data } = await gh<Gist>(`/gists/${cfg.gistId}`);
  if (data.owner?.login && data.owner.login !== cfg.owner) save({ ...cfg, owner: data.owner.login });
  for (const f of Object.values(data.files)) {
    if (f?.truncated && f.raw_url) { const r = await fetch(f.raw_url, { cache: "no-store" }); f.content = await r.text(); f.truncated = false; }
  }
  return data;
}

/** Workout Path's state, as its gist has it now. */
export async function readWorkoutPath(): Promise<AppState> {
  const g = await readGist();
  const text = g.files[WP_FILE]?.content;
  if (!text) throw new GistError(`The gist has no ${WP_FILE}.`);
  try { return normalize(JSON.parse(text)); } catch { throw new GistError(`${WP_FILE} in the gist isn't readable JSON.`); }
}

/** Change files in the gist: text to write, null to delete. */
export async function patchGist(files: Record<string, { content: string } | null>): Promise<void> {
  if (!cfg?.gistId) throw new GistError("No gist on this device yet.");
  await gh<Gist>(`/gists/${cfg.gistId}`, { method: "PATCH", body: JSON.stringify({ files }) });
}
