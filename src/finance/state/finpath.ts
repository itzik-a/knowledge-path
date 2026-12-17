/* Training's gist token on this device, offered when connecting Finance's gist (the same kind of token works for
   both gists). */
import { getSecret } from "../../lib/secrets";

/** The token Training uses for the watch's gist, on this device. */
export function trainingToken(): string | null {
  let c: { token?: string } | null = null;
  try { c = JSON.parse(getSecret("knowledgePath.watchGist") || "null") as { token?: string } | null; } catch { /* none */ }
  return c?.token || null;
}
