/* A web address as the vault knows it: the saved link with that address gives a preview card (a link written
   `[text](url "preview")`, PLAN.md §33) its picture and site. Nothing is fetched: an address the vault hasn't saved
   gets a card with its text and host only. */
import type { Index } from "../../shared/index.ts";

export type LinkInfo = { image?: string; site?: string };

// only the host in lower case: "youtu.be/aB1" and "youtu.be/Ab1" are two videos
const key = (url: string) => url.trim().replace(/^https?:\/\/(www\.)?/i, "").replace(/[/#?]+$/, "").replace(/^[^/?#]+/, (h) => h.toLowerCase());
const cache = new WeakMap<Index, Map<string, LinkInfo>>();

export function linkInfoOf(ix: Index, url: string): LinkInfo | undefined {
  let byUrl = cache.get(ix);
  if (!byUrl) {
    byUrl = new Map();
    for (const d of ix.docs.values()) {
      const r = d.resource;
      if (!r?.url || d.sealed) continue;
      byUrl.set(key(r.url), { image: /^https:\/\//i.test(r.image ?? "") ? r.image : undefined, site: r.site });
    }
    cache.set(ix, byUrl);
  }
  return byUrl.get(key(url));
}
