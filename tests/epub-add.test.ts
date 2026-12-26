// Adding an EPUB to a book that has a page already (src/state/epubs.ts): what the page says stays.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DOMParser } from "linkedom";
import { strToU8, zipSync } from "fflate";
import { addToNotes, splitFrontmatter } from "../shared/vault.ts";
import type { BlobRec } from "../src/state/db";

Object.assign(globalThis, { DOMParser });
const noop = () => {};
const blobs = new Map<string, BlobRec>();
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop } } });
vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: noop, removeItem: noop });
vi.mock("../src/state/db", () => ({
  getMeta: async () => undefined, setMeta: async () => {}, loadAll: async () => [], saveFiles: async () => {}, reopen: noop,
  allBlobs: async () => [...blobs.values()], getBlob: async (p: string) => blobs.get(p), putBlob: async (b: BlobRec) => { blobs.set(b.path, b); }, deleteBlob: async (p: string) => { blobs.delete(p); },
}));

const book = () => new File([zipSync({
  mimetype: strToU8("application/epub+zip"),
  "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
  "content.opf": strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Meditations</dc:title><dc:creator>Marcus Aurelius Antoninus</dc:creator><dc:language>en</dc:language></metadata><manifest><item id="c" href="c.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c"/></spine></package>`),
  "c.xhtml": strToU8(`<html xmlns="http://www.w3.org/1999/xhtml"><body><p>Text.</p></body></html>`),
}) as Uint8Array<ArrayBuffer>], "m.epub", { type: "application/epub+zip" });

let s: typeof import("../src/state/store.ts"), e: typeof import("../src/state/epubs.ts");
beforeEach(async () => {
  vi.resetModules();
  blobs.clear();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
  e = await import("../src/state/epubs.ts");
});

describe("an EPUB for a book on the shelf", () => {
  it("keeps the page's author, cover and language", async () => {
    s.writeFile("Resources/Meditations.md", "---\ntype: book\nauthor: Marcus Aurelius\nimage: https://x.y/c.jpg\nlanguage: el\n---\nMy notes\n");
    const page = await e.addEpub(book(), { into: "Resources/Meditations.md" });
    expect(page).toBe("Resources/Meditations.md");
    const { fm, body } = splitFrontmatter(s.readFile(page)!);
    expect(fm).toMatchObject({ author: "Marcus Aurelius", image: "https://x.y/c.jpg", language: "el" });
    expect(String(fm.epub)).toMatch(/^\[\[EPUBs\//);
    expect(body).toBe("My notes\n");
  });
  it("fills in what the page doesn't say", async () => {
    s.writeFile("Resources/Meditations.md", "---\ntype: book\n---\n");
    await e.addEpub(book(), { into: "Resources/Meditations.md" });
    expect(splitFrontmatter(s.readFile("Resources/Meditations.md")!).fm).toMatchObject({ author: "Marcus Aurelius Antoninus", language: "en" });
  });
});

describe("a note typed with a file", () => {
  it("goes with the page's notes, before its highlights and cards", () => {
    expect(addToNotes("Mine\n\n## Highlights\n\n> A\n", "From Dana")).toBe("Mine\n\nFrom Dana\n\n## Highlights\n\n> A\n");
    expect(addToNotes("", "From Dana")).toBe("From Dana\n");
  });
});
