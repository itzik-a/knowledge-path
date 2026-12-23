import { describe, expect, it } from "vitest";
import { renderMarkdown, sectionOf } from "../src/lib/markdown.ts";

const env = { resolve: () => undefined };

describe("reading view markdown", () => {
  it("renders ==highlights== as <mark>, with markup inside", () => {
    expect(renderMarkdown("a ==big **idea**== here", env)).toContain("<mark>big <strong>idea</strong></mark>");
    expect(renderMarkdown("x == y == z", env)).not.toContain("<mark>");
  });
  it("renders Obsidian callouts: a class by type and the first line as the title", () => {
    const h = renderMarkdown("> [!warning] Careful\n> Hot pan.", env);
    expect(h).toContain('class="callout callout-warn"');
    expect(h).toContain('<span class="callout-title"><span class="callout-icon" aria-hidden="true"></span>Careful</span>');
    expect(h).toContain("Hot pan.");
    expect(renderMarkdown("> [!tip]\n> Text", env)).toContain("</span>Tip</span>");
    expect(renderMarkdown("> just a quote", env)).not.toContain("callout");
  });
  it("draws a link titled \"preview\" as a card, with the saved link's picture when the vault has one", () => {
    const h = renderMarkdown('[Bear Pro](https://www.bear.app/faq/ "preview")', env);
    expect(h).toContain('class="link-card"');
    expect(h).toContain('data-host="bear.app"');
    expect(h).not.toContain('title="preview"');
    const withPic = renderMarkdown('[Bear Pro](https://bear.app/faq/ "preview")', { ...env, linkInfo: () => ({ image: "https://bear.app/og.png", site: "Bear" }) });
    expect(withPic).toContain('<img src="https://bear.app/og.png"');
    expect(withPic).toContain('data-host="Bear"');
    expect(renderMarkdown("[Bear](https://bear.app/)", env)).not.toContain("link-card");
  });
});

describe("note embeds", () => {
  const notes: Record<string, string> = { Kant: "# Kant\n\n## Ethics\n\nAct only…\n\n- [ ] read\n\n## Life\n\nKönigsberg", Loop: "![[Loop]]" };
  const env2 = {
    resolve: (t: string) => (notes[t] != null ? `Notes/${t}.md` : undefined),
    embed: (t: string, h?: string) => { const b = notes[t]; if (b == null) return undefined; const x = h ? sectionOf(b, h) : b; return x == null ? undefined : { path: `Notes/${t}.md`, title: t, body: x }; },
  };
  it("shows a note's text, or one section, in a block with its tasks read-only", () => {
    const h = renderMarkdown("Before\n\n![[Kant#Ethics]]\n\nAfter", env2);
    expect(h).toMatch(/<div class="note-embed"><a class="embed-title wikilink" href="#doc\/[^"]*Kant[^"]*">Kant › Ethics<\/a>/);
    expect(h).toContain("Act only…");
    expect(h).not.toContain("Königsberg");
    expect(h).toContain('class="task-box" disabled');
    expect(h).not.toMatch(/<p[^>]*>\s*<div class="note-embed"/);
  });
  it("keeps each note's footnotes and link definitions to itself", () => {
    const n: Record<string, string> = { Child: "Child text[^1]\n\n[^1]: child note", Bare: "[x]" };
    const e = { resolve: (t: string) => (n[t] ? `Notes/${t}.md` : undefined), embed: (t: string) => (n[t] ? { path: `Notes/${t}.md`, title: t, body: n[t] } : undefined) };
    const h = renderMarkdown("Mine[^1]\n\n![[Child]]\n\n![[Bare]]\n\n[^1]: parent note\n\n[x]: https://b.example", e);
    for (const t of ["child note", "parent note"]) expect(h.split(t).length - 1, t).toBe(1);
    expect(h).toMatch(/note-embed[\s\S]*child note[\s\S]*parent note/);
    expect(h).not.toContain("https://b.example"); // the embedded note has no such link
  });
  it("an embed inside a sentence stays a link, and embeds stop going deeper", () => {
    expect(renderMarkdown("see ![[Kant]] here", env2)).not.toContain("note-embed");
    const deep = renderMarkdown("![[Loop]]", { ...env2, self: "Notes/Other.md" });
    expect((deep.match(/note-embed/g) ?? []).length).toBe(2);
    expect(renderMarkdown("![[Loop]]", { ...env2, self: "Notes/Loop.md" })).not.toContain("note-embed");
  });
});

describe("list direction", () => {
  it("a list whose first item is Hebrew is rtl; others are left as they were", () => {
    expect(renderMarkdown("- אפשר להוסיף כמון.\n- עוד", { resolve: () => undefined })).toMatch(/^<ul dir="rtl">/);
    expect(renderMarkdown("1. 15 דקות בלחץ", { resolve: () => undefined })).toMatch(/^<ol dir="rtl">/);
    expect(renderMarkdown("- one\n- שתיים", { resolve: () => undefined })).toMatch(/^<ul>/);
  });
});

describe("citations", () => {
  it("a link whose text is a number is a citation chip; others aren't", () => {
    const h = renderMarkdown('Up to us [1](#doc/Notes/Control.md?find=up%20to "Control")[12](https://x.org "X").', env);
    expect(h).toContain('<a href="#doc/Notes/Control.md?find=up%20to" title="Control" class="cite">1</a>');
    expect(h).toMatch(/<a href="https:\/\/x.org" title="X" target="_blank" rel="noopener" class="cite">12<\/a>/);
    expect(renderMarkdown("[page 1](#doc/a.md)", env)).not.toContain("cite");
  });
});
