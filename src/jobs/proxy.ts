/* Reading other sites from the device, through the sync service's /fetch (hub-sync's src/proxy.ts; PLAN.md §43,
   milestone 177): a browser can't read them itself (CORS). The service sees the address and the page, keeps nothing. */
import { HubError, hubApi, hubConfig } from "../state/hubsync";
import type { PageFetch } from "../../enricher/net.ts";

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
