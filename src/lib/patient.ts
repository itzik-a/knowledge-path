/* fetch for the sync service that gives up on a connection gone dead. Left alone, a browser can wait minutes for an
   answer that isn't coming, and every later sync waits behind it. The limit is on silence, not on the whole request:
   a big answer that keeps coming, however slowly, isn't cut off. */

/** This long without an answer, or without more of one, and the connection counts as dead. */
export const QUIET_MS = 30_000;
/** What goes out isn't heard of until all of it has arrived, so it gets time to: at least this much a millisecond
    (20 KB a second, a poor phone connection). */
const SENT_PER_MS = 20;

const sizeOf = (b: RequestInit["body"]) => (typeof b === "string" ? b.length : b instanceof Uint8Array ? b.byteLength : 0);

/** The answer and all of its bytes; throws when it can't be reached or goes quiet. */
export async function patientFetch(url: string, init: RequestInit = {}): Promise<{ res: Response; bytes: Uint8Array<ArrayBuffer> }> {
  const ctl = new AbortController();
  let timer = setTimeout(() => ctl.abort(), QUIET_MS + sizeOf(init.body) / SENT_PER_MS);
  const heard = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), QUIET_MS); };
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    heard();
    const parts: Uint8Array[] = [];
    const reader = res.body?.getReader();
    for (let r = await reader?.read(); r && !r.done; r = await reader!.read()) { heard(); parts.push(r.value); }
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { bytes.set(p, at); at += p.length; }
    return { res, bytes };
  } finally { clearTimeout(timer); }
}
