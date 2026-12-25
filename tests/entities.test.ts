// Character codes no character has (PLAN.md §55, finding 21): shown as �, never the end of the page or feed they're in.
import { describe, expect, it } from "vitest";
import type { Source } from "../shared/feed.ts";
import { charOf } from "../shared/entities.ts";
import { plainText } from "../shared/words.ts";
import { readTranslation } from "../shared/translate.ts";
import { decodeEntities, setPageFetch, stripHtml, type PageFetch } from "../enricher/net.ts";
import { readFeed } from "../feed/sources.ts";

const ODD = "&#x110000; &#99999999; &#0; &#xD83C; &#" + "9".repeat(400) + ";";

describe("a character code", () => {
  it("that's a character is that character", () => {
    expect([charOf(0x5d0), charOf(8217), charOf(0x1f389)]).toEqual(["א", "’", "🎉"]);
    expect(decodeEntities("&#1488;&#x1F389;&amp;")).toBe("א🎉&");
  });
  it("that can't be one is �, everywhere text is decoded", () => {
    const five = "� � � � �";
    expect(decodeEntities(ODD)).toBe(five);
    expect(stripHtml(`<p>${ODD}</p>`)).toBe(five);
    expect(plainText(`<b>${ODD}</b>`)).toBe(five);
    expect(readTranslation({ data: { translations: [{ translatedText: ODD }] } })?.text).toBe(five);
  });
});

describe("a feed with a character code that can't be one", () => {
  it("is read, that item too", async () => {
    const page: PageFetch = async (url) => ({
      url, status: 200, type: "application/rss+xml",
      data: new TextEncoder().encode(`<?xml version="1.0"?><rss version="2.0"><channel><title>News</title>
        <item><title>First</title><link>https://example.com/1</link></item>
        <item><title>Prices &#x110000; rise</title><link>https://example.com/2</link></item></channel></rss>`),
    });
    setPageFetch(page);
    const src: Source = { id: "s", name: "News", kind: "rss", url: "https://example.com/feed", enabled: true, updatedAt: 0 };
    const items = await readFeed(src, "https://example.com/feed");
    expect(items.map((i) => i.title).sort()).toEqual(["First", "Prices � rise"]);
  });
});
