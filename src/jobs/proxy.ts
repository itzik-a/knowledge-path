/* Reading other sites from the device, through the sync service's /fetch (hub-sync's src/proxy.ts; PLAN.md §43,
   milestone 177): a browser can't read them itself (CORS). The service sees the address and the page, keeps nothing. */
import { HubError, hubApi, hubConfig } from "../state/hubsync";
import { HttpError, type Fetcher, type Got } from "../../enricher/rsarchive/net.ts";
import type { PageFetch } from "../../enricher/net.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One page through the service: its bytes, where it ended up, the site's status. */
export async function viaService(url: string, o: { accept?: string; timeoutMs?: number } = {}): Promise<{ url: string; status: number; type: string; data: Uint8Array; retryAfter?: number }> {
  const cfg = hubConfig();
  if (!cfg?.session) throw new HubError("Sign in to the sync service to read other sites", 401);
  const q = new URLSearchParams({ url });
  if (o.accept) q.set("accept", o.accept);
  const res = await fetch(`${cfg.url}/fetch?${q}`, {
    headers: { Authorization: `Bearer ${cfg.session}` },
    signal: AbortSignal.timeout((o.timeoutMs ?? 25_000) + 10_000),
  });
  if (!res.ok) {
    let why = `HTTP ${res.status}`;
    try { why = ((await res.json()) as { error?: string }).error ?? why; } catch { /* not JSON */ }
    if (res.status === 401) void hubApi()("GET", "/auth/me").catch(() => {}); // lets the app notice it's signed out
    throw new Error(res.status === 502 ? why : `The sync service: ${why}`);
  }
  return {
    url: res.headers.get("X-Final-Url") || url,
    status: Number(res.headers.get("X-Status")) || 200,
    type: res.headers.get("Content-Type") ?? "",
    data: new Uint8Array(await res.arrayBuffer()),
    retryAfter: Number(res.headers.get("Retry-After")) || undefined,
  };
}

/** The enricher's and collector's page fetch (`setPageFetch`). */
export const pageViaService: PageFetch = (url, o) => viaService(url, o);

/** The rsarchive scraper's Fetcher: one page at a time, `delayMs` apart, retrying 429 / 5xx like its own. */
export function fetcherViaService(opts: { delayMs?: number; retries?: number; log?: (m: string) => void; stopped?: () => boolean } = {}): Fetcher {
  const delayMs = opts.delayMs ?? 1000;
  const retries = opts.retries ?? 3;
  let last = 0;
  return {
    async get(raw) {
      const url = raw.split("#")[0];
      for (let attempt = 0; ; attempt++) {
        if (opts.stopped?.()) throw new Error("Stopped");
        const wait = last + delayMs - Date.now();
        if (wait > 0) await sleep(wait);
        last = Date.now();
        let status = 0, retryAfter: number | undefined, err: unknown;
        try {
          const r = await viaService(url, { timeoutMs: 30_000 });
          if (r.status >= 200 && r.status < 300) return { url: r.url, type: r.type, data: r.data } satisfies Got;
          status = r.status; retryAfter = r.retryAfter;
          err = new HttpError(r.status, url);
        } catch (e) { err = e; }
        const retryable = status === 0 || status === 429 || status >= 500;
        if (!retryable || attempt >= retries) throw err;
        const backoff = retryAfter ? retryAfter * 1000 : 2000 * 2 ** attempt;
        opts.log?.(`retrying in ${Math.round(backoff / 1000)} s`);
        await sleep(backoff);
      }
    },
  };
}
