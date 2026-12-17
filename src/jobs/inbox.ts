/* The capture inbox (PLAN.md §43): links shared from the phone's Shortcut wait on the sync service (POST /inbox
   with the capture key, which can only add) until a signed-in device files them here as saved links, like the
   Shortcut's own files did on GitHub (`provisional`, so the enricher names them after the page). */
import { guessType } from "../../shared/vault.ts";
import { createResource } from "../state/actions";
import { hubActive, hubApi } from "../state/hubsync";
import { showToast } from "../lib/toast";

interface Item { id: string; at: number; url?: string; title?: string; text?: string }

let busy: Promise<void> | null = null;

export function fileInbox(): Promise<void> {
  if (!hubActive()) return Promise.resolve();
  busy ??= (async () => {
    try {
      const api = hubApi();
      const { items } = await api<{ items: Item[] }>("GET", "/inbox");
      let n = 0;
      for (const it of items) {
        const host = it.url ? (() => { try { return new URL(it.url!).hostname.replace(/^www\./, ""); } catch { return undefined; } })() : undefined;
        const quote = it.text ? it.text.split("\n").map((l) => `> ${l}`).join("\n") : undefined;
        createResource({ title: it.title || host || "Shared link", url: it.url, type: (it.url && guessType(it.url)) || "article", topics: [], notes: quote, provisional: !it.title });
        await api("DELETE", `/inbox/${encodeURIComponent(it.id)}`);
        n++;
      }
      if (n) showToast(n === 1 ? "A shared link is in the Inbox" : `${n} shared links are in the Inbox`);
    } catch { /* offline or signed out: next sync */ }
    finally { busy = null; }
  })();
  return busy;
}

/** A new capture key for the Shortcut (the old one stops working): shown once. */
export const newCaptureKey = async () => (await hubApi()<{ captureKey: string }>("POST", "/auth/capture", {})).captureKey;
export const hasCaptureKey = async () => (await hubApi()<{ set: boolean }>("GET", "/auth/capture")).set;
