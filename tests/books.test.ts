/* Books from rsarchive.org: the chapter notes a vault got before 2026-12-25 (PLAN.md §54) still read as they did. */
import { describe, expect, it } from "vitest";
import { bookFolderOf, chaptersIn, citation, isRsarchive, plainLinks, readingText, sectionsOf } from "../shared/books.ts";
import { buildIndex, inbox, parseDoc, resolve, type Doc } from "../shared/index.ts";
import { kindOf } from "../shared/vault.ts";
import { renderMarkdown } from "../src/lib/markdown.ts";

const ix = (files: Record<string, string>) => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));

const FOLDER = "Books/The Inner Nature of Music and the Experience of Tone (GA 283)";
/** A chapter as it was imported. */
const CHAPTER = `---
title: "Lecture I: The Inner Nature of Music I"
book: "[[Inner Nature of Music]]"
author: "Rudolf Steiner"
ga: "283"
order: 1
date: 1906-12-03
place: "Cologne"
translator: "Maria St. Goar"
source: "https://rsarchive.org/Lectures/GA283/English/AP1983/19061203p01.html"
---

*3 December 1906, Cologne*

\\[1\\] For those who care to reflect on it. ^p1

\\[2\\] The sentient soul[^1] is incorporated. ^p2

[^1]: A footnote.

---

[[Inner Nature of Music|Contents]] · [[02 Lecture II|Lecture II]] →
`;
const FILES = { [`${FOLDER}/01 Lecture I - The Inner Nature of Music I.md`]: CHAPTER };

describe("books", () => {
  it("files in Books/<book>/ are chapters", () => {
    expect(kindOf("Books/Riddles (GA 18)/01 Introduction.md")).toBe("chapter");
    expect(kindOf("Books/A loose note.md")).toBe("note");
    expect(kindOf("Books/A/B/deeper.md")).toBe("note");
  });

  it("finds a book's folder from its home's frontmatter", () => {
    expect(bookFolderOf({ book: "Books/Riddles (GA 18)", chapters: 22 })).toBe("Books/Riddles (GA 18)");
    // asked for, or failed, before importing was removed
    for (const fm of [{ book: "pending" }, { book: "failed", bookError: "404" }, {}]) expect(bookFolderOf(fm)).toBeUndefined();
    expect(isRsarchive("https://rsarchive.org/Books/GA018/")).toBe(true);
    expect(isRsarchive("https://example.org/rsarchive.org/")).toBe(false);
  });

  it("reads chapters: order, date, place, book link; not in the inbox", () => {
    const home = "Resources/Inner Nature of Music.md";
    const index = ix({ ...FILES, [home]: "---\ntype: book\nurl: https://rsarchive.org/Lectures/GA283/English/AP1983/\nbook: Books/The Inner Nature of Music and the Experience of Tone (GA 283)\n---\n" });
    const chapters = chaptersIn(index, "Books/The Inner Nature of Music and the Experience of Tone (GA 283)");
    expect(chapters).toHaveLength(1);
    const ch = chapters[0];
    expect(ch.kind).toBe("chapter");
    expect(ch.title).toBe("Lecture I: The Inner Nature of Music I");
    expect(ch.chapter).toMatchObject({ book: "Inner Nature of Music", order: 1, date: "1906-12-03", place: "Cologne", translator: "Maria St. Goar", ga: "283" });
    expect(resolve(index, ch.chapter!.book!, ch.path)).toBe(home);
    expect(inbox(index).map((d) => d.path)).toEqual([home]);
    expect(sectionsOf(chapters)).toEqual([{ heading: undefined, chapters }]);
  });

  it("shows the text without its date line and navigation, with block ids hidden", () => {
    const body = parseDoc(Object.keys(FILES)[0], CHAPTER).body;
    expect(body).toMatch(/^\n?\*3 December 1906, Cologne\*/);
    expect(body).toMatch(/\|Contents\]\] · \[\[02 Lecture II\|Lecture II\]\] →\s*$/);
    const text = readingText(body);
    expect(text).toMatch(/^\\\[1\\\] For those who care/);
    expect(text).not.toContain("|Contents]]");
    const html = renderMarkdown(text, { resolve: () => undefined });
    expect(html).toContain('<p dir="auto" data-block="p1">[1] For those who care');
    expect(html).not.toMatch(/\^p\d/);
  });

  it("renders footnotes without links the hash router would follow", () => {
    const html = renderMarkdown("The sentient soul[^1] is incorporated.\n\n[^1]: Steiner distinguishes here.", { resolve: () => undefined });
    expect(html).toContain('soul<sup class="fn-ref">1</sup> is');
    expect(html).toContain('<li class="footnote-item" value="1"><p dir="auto">Steiner distinguishes here.</p>');
    expect(html).not.toContain('href="#fn');
  });

  it("cites a paragraph for a highlight, and shows links as plain text", () => {
    const cite = citation({ name: "02 Lecture I - The Inner Nature of Music I", title: "Lecture I: The Inner Nature of Music I" }, "p12");
    expect(cite).toBe("[[02 Lecture I - The Inner Nature of Music I#^p12|Lecture I: The Inner Nature of Music I, ¶ 12]]");
    expect(plainLinks(`From ${cite}`)).toBe("From Lecture I: The Inner Nature of Music I, ¶ 12");
    expect(plainLinks("See [[Stoicism]] and [[Note#Heading]]")).toBe("See Stoicism and Note");
  });
});
