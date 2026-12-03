import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc, type Doc, type Index } from "../shared/index.ts";
import {
  answerMarkdown, answerOf, askCallout, askNoteBody, askNoteTitle, askable, bestPassages, docText, findWords, passages,
  runTool, scopePaths, sharedTopics, suggestedQuestions, type AskCtx,
} from "../shared/vaultask.ts";

const files: Record<string, string> = {
  "Topics/Philosophy.md": "---\ndescription: Big questions\n---\nOverview.",
  "Topics/Philosophy/Stoicism.md": "---\ndescription: The Stoics\n---\n",
  "Notes/Control.md": "---\ntopics:\n  - \"[[Stoicism]]\"\ncreated: 2026-12-01\n---\nThe dichotomy of control: some things are up to us.\n\n## Practice\n\nEvening review, like [[Marcus Aurelius]] did.",
  "People/Marcus Aurelius.md": "---\nborn: 121\n---\nRoman emperor who wrote the Meditations.",
  "Resources/Meditations.md": "---\ntype: book\nauthor: Marcus Aurelius\nsummary: Private notes on Stoic practice.\narticle: .hub/articles/Meditations.md\ntopics:\n  - \"[[Stoicism]]\"\n---\nMy note: reread book 2.\n",
  ".hub/articles/Meditations.md": "Begin the morning by saying to thyself: I shall meet with the busy-body.",
  "Notes/Secret.md": "---\nprivate: true\n---\nMy secret stoic plan.",
  "Nutrition/2026/2026-12-01.md": "---\nprivate: true\n---\n## Breakfast\n- 2 eggs",
  "Habits/Meditate.md": "---\ngoal: daily\n---\n## Log\n- 2026-12-01",
  "Journal/2026/2026-12-02.md": "Thought about control and stoic calm today.",
};
const ix = (): Index => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)])));
const read = (p: string) => files[p];
/** a stand-in for MiniSearch: files whose text has any query word, in file order */
const find = (index: Index) => (q: string): Doc[] => {
  const ws = q.toLowerCase().split(/\W+/).filter((w) => w.length > 1);
  return [...index.docs.values()].filter((d) => ws.some((w) => `${d.title} ${d.body}`.toLowerCase().includes(w)));
};
const ctx = (locked = false, topic?: string): AskCtx => { const i = ix(); return { ix: i, scope: { locked, topic }, find: find(i), read }; };

describe("what Claude may read", () => {
  it("leaves out food days, habits, hub data and locked notes unless asked", () => {
    const i = ix();
    const ok = (p: string, locked = false) => askable(i.docs.get(p), { locked });
    expect(ok("Notes/Control.md")).toBe(true);
    expect(ok("Journal/2026/2026-12-02.md")).toBe(true);
    expect(ok("Nutrition/2026/2026-12-01.md", true)).toBe(false);
    expect(ok("Habits/Meditate.md")).toBe(false);
    expect(ok("Notes/Secret.md")).toBe(false);
    expect(ok("Notes/Secret.md", true)).toBe(true);
  });

  it("limits to a topic and its subtopics", () => {
    const i = ix();
    const s = scopePaths(i, { locked: false, topic: [...i.topics.values()].find((t) => t.name === "Philosophy")!.id })!;
    expect(s.has("Notes/Control.md")).toBe(true);
    expect(s.has("Resources/Meditations.md")).toBe(true);
    expect(s.has("Journal/2026/2026-12-02.md")).toBe(false);
  });

  it("reads a saved link with its summary, my notes and the saved article", () => {
    const d = ix().docs.get("Resources/Meditations.md")!;
    const t = docText(d, read);
    expect(t).toContain("By Marcus Aurelius.");
    expect(t).toContain("Summary: Private notes on Stoic practice.");
    expect(t).toContain("My notes:\nMy note: reread book 2.");
    expect(t).toContain("The saved article:\nBegin the morning");
  });
});

describe("passages", () => {
  it("splits at blank lines and headings, joins short ones, cuts long ones at sentences", () => {
    expect(passages("# A\nOne.\n\n## B\nTwo.")).toEqual(["# A\nOne.", "## B\nTwo."]);
    expect(passages("short.\n\nalso short.")).toEqual(["short.\n\nalso short."]);
    const long = Array.from({ length: 60 }, (_, k) => `Sentence number ${k} is here.`).join(" ");
    const ps = passages(long);
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.every((p) => p.length <= 1200)).toBe(true);
    expect(ps[0].endsWith(".")).toBe(true);
  });

  it("picks the passages with the query's words, in their order", () => {
    const text = ["Intro about nothing much at all, long enough to stand alone as its own passage here. ".repeat(3), "Stoic control is the key.", "Unrelated tail ".repeat(20)].join("\n\n");
    const best = bestPassages(text, "control");
    expect(best).toHaveLength(1);
    expect(best[0].startsWith("Stoic control is the key.")).toBe(true);
  });
});

describe("the tools", () => {
  it("search returns search results with the vault path as the source, not locked notes", () => {
    const out = runTool(ctx(), "search", { query: "stoic" });
    const sources = out.content.map((c) => (c.type === "search_result" ? c.source : ""));
    expect(sources).toContain("Resources/Meditations.md");
    expect(sources).not.toContain("Notes/Secret.md");
    expect(out.step).toBe("Searching “stoic”");
    const r = out.content.find((c) => c.type === "search_result")!;
    expect(r).toMatchObject({ type: "search_result", citations: { enabled: true } });
    expect(runTool(ctx(true), "search", { query: "secret" }).content.map((c) => (c.type === "search_result" ? c.source : ""))).toContain("Notes/Secret.md");
  });

  it("search filters by kind, topic and date", () => {
    const src = (o: object) => runTool(ctx(), "search", { query: "control", ...o }).content.flatMap((c) => (c.type === "search_result" ? [c.source] : []));
    expect(src({ kind: "journal" })).toEqual(["Journal/2026/2026-12-02.md"]);
    expect(src({ topic: "stoicism" })).toEqual(["Notes/Control.md"]);
    expect(src({ after: "2026-12-02" })).toEqual(["Journal/2026/2026-12-02.md"]);
    expect(runTool(ctx(), "search", { query: "x", topic: "Nope" }).isError).toBe(true);
  });

  it("read gives a file by title, or one section", () => {
    const all = runTool(ctx(), "read", { file: "Control" });
    expect(all.content[0]).toMatchObject({ source: "Notes/Control.md" });
    const sec = runTool(ctx(), "read", { file: "Notes/Control.md", section: "practice" });
    const texts = sec.content[0].type === "search_result" ? sec.content[0].content.map((c) => c.text) : [];
    expect(texts.join("\n")).toContain("Evening review");
    expect(texts.join("\n")).not.toContain("dichotomy");
    expect(runTool(ctx(), "read", { file: "Secret" }).isError).toBe(true);
  });

  it("topic lists what it holds; backlinks finds the lines that link", () => {
    const t = runTool(ctx(), "topic", { name: "Philosophy" }).content[0];
    expect(t.type === "text" && t.text).toMatch(/Meditations \(book, Marcus Aurelius; Resources\/Meditations.md\): Private notes/);
    const b = runTool(ctx(), "backlinks", { file: "Marcus Aurelius" }).content[0];
    expect(b).toMatchObject({ source: "Notes/Control.md" });
    expect(b.type === "search_result" && b.content[0].text).toContain("[[Marcus Aurelius]]");
  });
});

describe("the answer", () => {
  const blocks = [
    { type: "thinking", thinking: "" },
    { type: "text", text: "You wrote that " },
    { type: "text", text: "some things are up to us", citations: [{ type: "search_result_location", source: "Notes/Control.md", title: "Control (note)", cited_text: "The dichotomy of control: some things are up to us." }] },
    { type: "text", text: ", and Marcus says to expect the busy-body", citations: [{ type: "search_result_location", source: "Resources/Meditations.md", title: "x", cited_text: "Begin the morning" }, { type: "search_result_location", source: "Notes/Control.md", title: "x", cited_text: "Evening review" }] },
    { type: "text", text: ". The web agrees.", citations: [{ type: "web_search_result_location", url: "https://example.com/stoa", title: "Stoa", cited_text: "Stoics" }] },
  ];
  const titles: Record<string, string> = { "Notes/Control.md": "Control", "Resources/Meditations.md": "Meditations" };
  const a = answerOf(blocks, (p) => titles[p]);

  it("numbers sources by first citation and keeps their passages", () => {
    expect(a.sources.map((s) => [s.n, s.ref, s.title, s.web])).toEqual([
      [1, "Notes/Control.md", "Control", false], [2, "Resources/Meditations.md", "Meditations", false], [3, "https://example.com/stoa", "Stoa", true],
    ]);
    expect(a.sources[0].quotes).toEqual(["The dichotomy of control: some things are up to us.", "Evening review"]);
    expect(a.parts[2].cites.map((c) => c.n)).toEqual([2, 1]);
  });

  it("renders numbered links for the page and footnotes for a note", () => {
    const md = answerMarkdown(a, (s, q) => (s.web ? s.ref : `#doc/${s.ref}?find=${encodeURIComponent(findWords(q))}`));
    expect(md).toContain('some things are up to us [1](#doc/Notes/Control.md?find=The%20dichotomy%20of%20control%3A%20some%20things%20are "Control")');
    expect(md).toContain('[3](https://example.com/stoa "Stoa")');
    const body = askNoteBody("What do I think about control?", a, (p) => titles[p]);
    expect(body).toContain("> [!question] What do I think about control?");
    expect(body).toContain("some things are up to us[^1], and Marcus says to expect the busy-body[^2][^1]. The web agrees.[^3]");
    expect(body).toContain("[^1]: [[Control]]: “The dichotomy of control: some things are up to us.”");
    expect(body).toContain("[^3]: [Stoa](https://example.com/stoa): “Stoics”");
    const call = askCallout("Q?", a, (p) => titles[p]);
    expect(call.split("\n")[0]).toBe("> [!info] Claude: Q?");
    expect(call).toMatch(/^> You wrote that/m);
  });

  it("titles, shared topics and suggestions", () => {
    expect(askNoteTitle("What is: the <point>?")).toBe("What is the point");
    expect(askNoteTitle("x".repeat(30) + " " + "y".repeat(60)).endsWith("…")).toBe(true);
    const i = ix();
    expect(sharedTopics(i, a).map((id) => i.topics.get(id)!.name)).toEqual(["Stoicism"]);
    const qs = suggestedQuestions(i, "2026-12-03", { locked: false });
    expect(qs.length).toBeGreaterThan(0);
    expect(qs.some((q) => q.includes("Control"))).toBe(true);
  });
});
