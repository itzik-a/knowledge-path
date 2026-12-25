/* Names and titles cut from a longer text (shared/vault.ts cutAt, safeName; shared/launch.ts titleAndBody): never through
   the middle of an emoji, which no address can hold: one file named so took the whole app down (PLAN.md §55). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { clipNote } from "../shared/clip.ts";
import { noteParts, titleAndBody } from "../shared/launch.ts";
import { seedTitle } from "../shared/seeds.ts";
import { cutAt, firstLine, safeName, titleFromUrl, whole } from "../shared/vault.ts";
import { askNoteTitle } from "../shared/vaultask.ts";
import { docHref, graphHref, tagHref, topicHref, uri } from "../src/lib/route.ts";

const half = (s: string) => whole(s) !== s;

describe("cutting a text", () => {
  it("keeps whole emoji, at any length", () => {
    const s = "ab🎉cd👩‍💻ef";
    for (let n = 0; n <= s.length; n++) {
      const c = cutAt(s, n);
      expect(half(c)).toBe(false);
      expect(s.startsWith(c)).toBe(true);
      expect(c.endsWith("\u200D")).toBe(false);
    }
    expect(cutAt(s, 3)).toBe("ab");
    expect(cutAt(s, 4)).toBe("ab🎉");
    expect(cutAt(s, 99)).toBe(s);
  });
  it("in a file's name, an address, and every title made from a text", () => {
    const name = safeName("a".repeat(99) + "🎉 party");
    expect(name).toBe("a".repeat(99));
    expect(safeName("half \uD83C of one")).toBe("half of one");
    expect(docHref(`Notes/${name}.md`)).toBe(`#doc/Notes/${name}.md`);
    const long = (n: number) => "b".repeat(n - 1) + "🎉".repeat(80);
    for (const t of [titleAndBody(long(60)).title, seedTitle(long(80)), askNoteTitle(long(80)), firstLine(long(100)),
      clipNote({ cmd: "explain" }, long(50), "x", "m").title, titleFromUrl(`https://example.com/${encodeURIComponent(long(87))}`)]) expect(half(t)).toBe(false);
  });
  it("an address for a name that has half of one already is made without it, instead of failing", () => {
    for (const f of [docHref, topicHref, graphHref, tagHref, uri]) expect(() => f("Notes/Party \uD83C.md")).not.toThrow();
    expect(docHref("Notes/Party \uD83C.md")).toBe("#doc/Notes/Party%20.md");
    expect(docHref("Notes/Party 🎉.md")).toBe("#doc/Notes/Party%20%F0%9F%8E%89.md");
  });
});

describe("a typed note with no title", () => {
  const long = "I keep thinking about the walk by the river, how the light came through the reeds and how nobody else was there to see it at all.";
  it("keeps every word: a long first line only names the note", () => {
    const p = noteParts("", long);
    expect(p.body).toBe(long);
    expect(p.title.length).toBeLessThanOrEqual(61);
    expect(p.title.endsWith("…")).toBe(true);
    expect(noteParts("", `${long}\nand more`).body).toBe(`${long}\nand more`);
  });
  it("a short first line is the title, the rest the text; a typed title leaves the text whole", () => {
    expect(noteParts("  ", "# Trip ideas\nLisbon")).toEqual({ title: "Trip ideas", body: "Lisbon" });
    expect(noteParts("Ideas", "Lisbon\nPorto")).toEqual({ title: "Ideas", body: "Lisbon\nPorto" });
  });
});

describe("in the vault", () => {
  let s: typeof import("../src/state/store.ts");
  let a: typeof import("../src/state/actions.ts");
  beforeEach(async () => {
    vi.resetModules();
    s = await import("../src/state/store.ts");
    s.memoryOnly();
    s.noStamps();
    await s.init();
    a = await import("../src/state/actions.ts");
  });

  it("a new note keeps a title its file name can't hold", () => {
    const title = `What is ${"a very ".repeat(18)}long title: is it kept?`;
    const path = a.createNote({ title, body: "x\n" });
    expect(s.getIndex().docs.get(path)!.title).toBe(title);
    expect(a.createNote({ title: "Plain" })).toBe("Notes/Plain.md");
    expect(s.readFile("Notes/Plain.md")).not.toContain("title:");
  });

  it("files named with half an emoji get a name that opens, with the links to them", () => {
    s.writeFile("Notes/Party \uD83C.md", "the text\n");
    s.writeFile("Notes/Party.md", "another\n");
    s.writeFile("Notes/List.md", "see [[Party \uD83C]]\n");
    s.writeFile("Topics/Food \uD83C.md", "---\nname: Food\n---\n");
    s.writeFile("Topics/Food \uD83C/Bread.md", "---\nname: Bread\n---\n");
    expect(s.mendNames()).toBe(2);
    expect(s.readFile("Notes/Party 2.md")).toBe("the text\n");
    expect(s.readFile("Notes/Party.md")).toBe("another\n");
    expect(s.readFile("Notes/List.md")).toBe("see [[Party 2]]\n");
    expect(s.exists("Topics/Food/Bread.md")).toBe(true);
    expect(s.allRecords().filter((r) => half(r.path))).toEqual([]);
    expect(s.mendNames()).toBe(0);
  });
});
