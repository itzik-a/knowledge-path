/* Finance Path in the same browser (same origin, itzik-a.github.io): its saved copy and gist connection, to start
   Finance from them, and Training's gist token (the same kind of token works for both gists). Home Screen apps have
   their own storage, so on the iPhone these are usually missing and the token is pasted. Finance Path's own
   storage is only read, never changed. */
import type { SyncCfg } from "./lock";
import { getSecret } from "../../lib/secrets";

function read<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || "null") as T | null; } catch { return null; }
}

/** Finance Path's gist connection here: the token, and the unlocked key when it has one (no passphrase needed). */
export function financePathSync(): SyncCfg | null {
  const c = read<SyncCfg>("financePath.gist");
  return c && typeof c.token === "string" && c.token ? { token: c.token, gistId: c.gistId, key: c.key, salt: c.salt, iter: c.iter } : null;
}

/** Finance Path's saved state here (plain, as Finance Path keeps it). */
export function financePathState(): unknown | null {
  const s = read<{ txns?: unknown }>("financePath.v1");
  return s && typeof s === "object" ? s : null;
}

export const hasFinancePath = () => !!(financePathSync() || financePathState());

/** The token Training uses for the watch's gist, on this device. */
export function trainingToken(): string | null {
  let c: { token?: string } | null = null;
  try { c = JSON.parse(getSecret("knowledgePath.watchGist") || "null") as { token?: string } | null; } catch { /* none */ }
  return c?.token || null;
}
