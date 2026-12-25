/* Merging two copies of the state (this device and the synced one). Type-only imports, so it can be tested alone.
   - every list (sources, snapshots, txns, categories, recurring, loans): per item, the newer `updatedAt` wins
     (soft deletes win the same way)
   - settings: the copy with the newer `settings.updatedAt`, except the market-price key (`quotesKey`), which comes
     with the newer `quotesKeyAt`, and the dollar rate while it's kept fresh by itself, which comes with the newer
     `rateAt` (a refresh doesn't make the settings newer: until 2026-12-25 it did, and a device that opened Finance
     before its first sync dropped what had been set on another one) */
import type { AppState } from "../types";

function byId<T extends { id: string; updatedAt: number }>(a: T[], b: T[]): T[] {
  const out = new Map<string, T>();
  for (const x of a) out.set(x.id, x);
  for (const y of b) {
    const x = out.get(y.id);
    if (!x || (y.updatedAt || 0) > (x.updatedAt || 0)) out.set(y.id, y);
  }
  return [...out.values()];
}

function mergeSettings(local: AppState["settings"], remote: AppState["settings"]): AppState["settings"] {
  const [newer, older] = (remote.updatedAt || 0) > (local.updatedAt || 0) ? [remote, local] : [local, remote];
  const out = { ...newer };
  const k = (remote.quotesKeyAt || 0) > (local.quotesKeyAt || 0) ? remote : local;
  if (k.quotesKey) out.quotesKey = k.quotesKey; else delete out.quotesKey;
  if (k.quotesKeyAt) out.quotesKeyAt = k.quotesKeyAt; else delete out.quotesKeyAt;
  if (newer.rateAuto && older.rateAuto && (older.rateAt || 0) > (newer.rateAt || 0)) { out.usdIls = older.usdIls; out.rateAt = older.rateAt; }
  return out;
}

export function merge(local: AppState, remote: AppState): AppState {
  return {
    v: 1,
    sources: byId(local.sources, remote.sources),
    snapshots: byId(local.snapshots, remote.snapshots),
    txns: byId(local.txns, remote.txns),
    categories: byId(local.categories, remote.categories),
    recurring: byId(local.recurring, remote.recurring),
    loans: byId(local.loans ?? [], remote.loans ?? []),
    settings: mergeSettings(local.settings, remote.settings),
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
  };
}

/** JSON with object keys sorted and lists in id order, so two copies with the same content compare equal. */
export function serialize(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) => {
    if (Array.isArray(x) && x.every((i) => i && typeof i === "object" && typeof (i as { id?: unknown }).id === "string")) {
      return [...x].sort((a, b) => ((a as { id: string }).id < (b as { id: string }).id ? -1 : 1));
    }
    return x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : x;
  });
}
