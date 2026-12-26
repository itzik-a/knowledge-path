import { describe, expect, it } from "vitest";
import { buildIndex, inbox, itemsIn, parseDoc, pinnedDocs, resolve, type Doc } from "../shared/index.ts";
import { SEED } from "../shared/seed.ts";
import {
  parseStages, currentStage, roadmapState, withUpdated, touchUpdated,
  addHighlight, excerpt, extractLinks, extractTags, guessType, kindOf, parseHighlights, parseSteps, mapLinks, replaceHighlight,
  onlyTags, safeName, setBody, setFrontmatter, splitFrontmatter, strList, titleFromUrl, toggleStep, uniquePath,
} from "../shared/vault.ts";

const ix = (files: Record<string, string>) => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));

describe("frontmatter", () => {
  it("splits and parses", () => {
    const s = splitFrontmatter("---\ntype: book\ntopics:\n  - \"[[Stoicism]]\"\n---\nHello\n");
    expect(s.fm).toEqual({ type: "book", topics: ["[[Stoicism]]"] });
    expect(s.body).toBe("Hello\n");
  });
  it("handles no and empty frontmatter, and broken YAML", () => {
    expect(splitFrontmatter("Hello").body).toBe("Hello");
    expect(splitFrontmatter("---\n---\nHi").body).toBe("Hi");
    expect(splitFrontmatter("---\na: [\n---\nHi").fm).toEqual({});
  });
  it("sets keys, keeps the rest and comments, removes empties", () => {
    const t = "---\n# mine\ntype: book\nrating: 3\n---\nBody\n";
    const out = setFrontmatter(t, { status: "done", rating: undefined });
    expect(out).toBe("---\n# mine\ntype: book\nstatus: done\n---\nBody\n");
    expect(setFrontmatter("Body", { topics: ["[[A]]"] })).toBe('---\ntopics:\n  - "[[A]]"\n---\nBody');
    expect(setFrontmatter("---\na: 1\n---\nB", { a: undefined })).toBe("B");
  });
  it("setBody keeps the frontmatter", () => {
    expect(setBody("---\na: 1\n---\nold", "new")).toBe("---\na: 1\n---\nnew");
  });
  it("reads lists loosely, including unquoted [[links]]", () => {
    expect(strList("a, b")).toEqual(["a", "b"]);
    expect(strList(splitFrontmatter("---\ntopics:\n  - [[Stoicism]]\n---\n").fm.topics)).toEqual(["[[Stoicism]]"]);
  });
});

describe("links and tags", () => {
  it("finds wikilinks with headings, aliases and embeds, but not in code", () => {
    const l = extractLinks("See [[Stoicism#Ethics|the ethics]] and ![[pic.png]].\n```\n[[Not]]\n```\n`[[Nor]]` [md](Other%20Note.md)");
    expect(l.map((x) => [x.target, x.heading, x.alias, x.embed])).toEqual([
      ["Stoicism", "Ethics", "the ethics", false], ["pic.png", undefined, undefined, true], ["Other Note", undefined, undefined, false],
    ]);
  });
  it("finds tags, not headings or numbers or URL fragments", () => {
    expect(extractTags("# Heading\n#stoicism and #philosophy/ethics, #123 http://x.com/#frag #שלום", { tags: ["Extra"] }).sort())
      .toEqual(["extra", "philosophy/ethics", "stoicism", "שלום"]);
  });
  it("changes a link's target, and keeps its heading and alias", () => {
    expect(mapLinks("[[Old]] ![[old|x]] [[Folder/Old#h]] [[Older]]", (t) => (/(^|\/)old$/i.test(t) ? "New" : null))).toBe("[[New]] ![[New|x]] [[New#h]] [[Older]]");
  });
});

describe("kinds and names", () => {
  it("knows a file's kind from its folder", () => {
    expect(kindOf("Topics/Philosophy.md")).toBe("topic");
    expect(kindOf("Resources/Meditations.md")).toBe("resource");
    expect(kindOf("Journal/2026/2026-11-21.md")).toBe("journal");
    expect(kindOf("Journal/ideas.md")).toBe("note");
    expect(kindOf("Paths/Intro.md")).toBe("path");
    expect(kindOf("Notes/x.md")).toBe("note");
    expect(kindOf(".hub/articles/x.md")).toBe("hub");
  });
  it("makes safe, unique file names", () => {
    expect(safeName('Israel: A History / "Gilbert"?')).toBe("Israel A History Gilbert");
    expect(safeName("  ")).toBe("Untitled");
    const taken = new Set(["Notes/A.md", "Notes/A 2.md"]);
    expect(uniquePath("Notes", "A", (p) => taken.has(p))).toBe("Notes/A 3.md");
  });
  it("guesses types and placeholder titles from URLs", () => {
    expect(guessType("https://www.youtube.com/watch?v=x")).toBe("video");
    expect(guessType("https://arxiv.org/abs/1")).toBe("paper");
    expect(guessType("https://x.com/a/b.pdf")).toBe("paper");
    expect(guessType("https://example.com/")).toBe("site");
    expect(guessType("https://example.com/post/why-stoics-matter")).toBe("article");
    expect(titleFromUrl("https://www.example.com/post/why-stoics-matter.html")).toBe("Why stoics matter (example.com)");
    expect(titleFromUrl("https://example.com/12345")).toBe("example.com");
  });
  it("makes plain excerpts", () => {
    expect(excerpt("# T\nSee [[Stoicism|the Stoics]] and **bold** [x](http://y)\n- [ ] task")).toBe("See the Stoics and bold x task");
  });
});

describe("highlights", () => {
  const body = "My notes.\n\n## Highlights\n\n> First quote\n> line two\nmy comment\n\n> Second\n\n## After\nmore\n";
  it("parses quotes with comments", () => {
    const h = parseHighlights(body);
    expect(h.map((x) => [x.quote, x.comment])).toEqual([["First quote\nline two", "my comment"], ["Second", undefined]]);
  });
  it("adds to the section, or makes one", () => {
    expect(parseHighlights(addHighlight(body, "Third", "why")).map((x) => x.quote)).toEqual(["First quote\nline two", "Second", "Third"]);
    expect(addHighlight(body, "Third")).toContain("> Third\n\n## After");
    expect(addHighlight("Notes\n", "Q")).toBe("Notes\n\n## Highlights\n\n> Q\n");
    expect(addHighlight("", "Q")).toBe("## Highlights\n\n> Q\n");
  });
  it("edits and removes", () => {
    const h = parseHighlights(body);
    expect(parseHighlights(replaceHighlight(body, h[0], "Changed", "c")).map((x) => [x.quote, x.comment])).toEqual([["Changed", "c"], ["Second", undefined]]);
    expect(parseHighlights(replaceHighlight(body, h[0], null)).map((x) => x.quote)).toEqual(["Second"]);
  });
});

describe("study paths", () => {
  it("parses and toggles steps", () => {
    const b = "Intro\n- [ ] [[Meditations]]: books 2–4\n- [x] Read SEP\n  - [ ] nested is ignored\n";
    const s = parseSteps(b);
    expect(s.map((x) => [x.done, x.link])).toEqual([[false, "Meditations"], [true, undefined]]);
    expect(parseSteps(toggleStep(b, 1))[0].done).toBe(true);
    expect(parseSteps(toggleStep(b, 2))[1].done).toBe(false);
  });

  it("reads a roadmap's stages in order, with their own text and steps", () => {
    const b = "Read alongside [[X]].\n\n## Stage 0 · Start\n*Why?* · 1 week\n- [x] [[A]]\n- [x] B\n\n## Stage 1 · Next\n- [ ] [[C]]: ch. 1\n- [x] D\n";
    const { intro, stages } = parseStages(b);
    expect(intro).toBe("Read alongside [[X]].");
    expect(stages.map((s) => [s.title, s.text, s.steps.map((x) => x.text)])).toEqual([
      ["Stage 0 · Start", "*Why?* · 1 week", ["[[A]]", "B"]],
      ["Stage 1 · Next", "", ["[[C]]: ch. 1", "D"]],
    ]);
    expect(stages[1].steps[0].line).toBe(8); // the body line toggleStep uses
    expect(currentStage(stages)).toBe(1);
    expect(currentStage(parseStages(toggleStep(b, 8)).stages)).toBe(1);
    expect(currentStage(parseStages(toggleStep(toggleStep(b, 8), 4)).stages)).toBe(0);
  });

  it("says where a roadmap is: the current stage, its next step, the counts", () => {
    const b = "## One\n- [x] A\n- [x] B\n\n## Two\n- [x] C\n- [ ] [[D]]: ch. 2\n- [ ] E\n\n## Three\n- [ ] F\n";
    const r = roadmapState(b);
    expect([r.cur, r.next?.text, r.next?.link, r.done, r.total]).toEqual([1, "[[D]]: ch. 2", "D", 3, 6]);
    const all = roadmapState("## One\n- [x] A\n## Two\n- [x] B\n");
    expect([all.cur, all.next, all.done, all.total]).toEqual([1, undefined, 2, 2]);
    const flat = roadmapState("- [ ] A\n- [x] B\n");
    expect([flat.cur, flat.next, flat.stages.length]).toEqual([-1, undefined, 0]);
  });

  it("doesn't take ## Cards or ## Highlights for a stage", () => {
    const b = "## One\n- [ ] A\n\n## Cards\nWhat?::That\n\n## Two\n- [ ] B\n\n## Highlights\n> quote\n";
    const { stages } = parseStages(b);
    expect(stages.map((s) => [s.title, s.text])).toEqual([["One", ""], ["Two", ""]]);
  });

  it("a path without stage headings stays one list", () => {
    const flat = parseStages("Intro\n- [ ] [[A]]\n- [ ] B\n");
    expect(flat.stages).toEqual([]);
    expect(flat.intro).toBe("Intro");
    // headings with no steps under them aren't stages
    expect(parseStages("- [ ] A\n\n## Notes\nsome text\n").stages).toEqual([]);
    // steps before the first heading become an untitled first stage
    const s = parseStages("- [ ] A\n## Stage 1\n- [ ] B\n").stages;
    expect(s.map((x) => [x.title, x.steps.length])).toEqual([["", 1], ["Stage 1", 1]]);
  });
});

describe("ticked items sink (Apple Notes style)", () => {
  const b = "Shopping\n\n- [ ] eggs\n- [ ] milk\n  - oat if they have it\n- [ ] bread\n- [x] salt\n\nAfter\n- [ ] other list\n";
  it("moves a ticked item, with its sub-items, to the top of the ticked ones", () => {
    expect(toggleStep(b, 3, true)).toBe("Shopping\n\n- [ ] eggs\n- [ ] bread\n- [x] milk\n  - oat if they have it\n- [x] salt\n\nAfter\n- [ ] other list\n");
    expect(toggleStep("- [ ] a\n- [ ] b\n", 0, true)).toBe("- [ ] b\n- [x] a\n");
  });
  it("moves an unticked item to the end of the unticked ones", () => {
    const t = "- [x] a\n- [ ] b\n- [x] c\n";
    expect(toggleStep(t, 0, true)).toBe("- [ ] b\n- [ ] a\n- [x] c\n");
    expect(toggleStep("- [x] a\n- [x] b\n", 1, true)).toBe("- [ ] b\n- [x] a\n");
  });
  it("keeps nested lists and other lists apart", () => {
    const n = "- [ ] top\n  - [ ] one\n  - [ ] two\n- [ ] next\n";
    expect(toggleStep(n, 1, true)).toBe("- [ ] top\n  - [ ] two\n  - [x] one\n- [ ] next\n");
    expect(toggleStep("- [ ] a\n- plain\n- [ ] b\n", 0, true)).toBe("- [x] a\n- plain\n- [ ] b\n");
  });
  it("leaves the order alone without sink", () => {
    expect(toggleStep(b, 3)).toBe(b.replace("- [ ] milk", "- [x] milk"));
  });
});

describe("index", () => {
  const files = {
    "Topics/Philosophy.md": "---\nicon: 🦉\ncolor: 7\n---\n",
    "Topics/Philosophy/Stoicism.md": "",
    "Topics/History.md": "",
    "Topics/History/Ancient History/Ancient Rome.md": "",
    "Resources/Meditations.md": '---\ntopics:\n  - "[[Stoicism]]"\n---\n',
    "Journal/2026/2026-11-21.md": "Thinking about [[Stoicism]] today. #history",
    "Notes/Loose.md": "Nothing here",
    "Notes/Rome.md": "#ancient-rome",
  };
  const x = ix(files);
  it("builds the topic tree and inherits icon/colour", () => {
    expect(x.topicOrder).toEqual(["History", "History/Ancient History/Ancient Rome", "Philosophy", "Philosophy/Stoicism"]);
    expect(x.topics.get("Philosophy/Stoicism")).toMatchObject({ parent: "Philosophy", icon: "🦉", color: 7, depth: 1 });
    // a folder that isn't a topic is skipped: Ancient Rome's parent is History
    expect(x.topics.get("History/Ancient History/Ancient Rome")?.parent).toBe("History");
  });
  it("puts items in topics by property, link and tag", () => {
    expect(x.topicsOf.get("Resources/Meditations.md")).toEqual(["Philosophy/Stoicism"]);
    expect(x.topicsOf.get("Journal/2026/2026-11-21.md")?.sort()).toEqual(["History", "Philosophy/Stoicism"]);
    expect(x.topicsOf.get("Notes/Rome.md")).toEqual(["History/Ancient History/Ancient Rome"]);
    expect(itemsIn(x, "Philosophy").map((d) => d.path).sort()).toEqual(["Journal/2026/2026-11-21.md", "Resources/Meditations.md"]);
    expect(itemsIn(x, "Philosophy", false)).toEqual([]);
  });
  it("resolves links and backlinks; inbox has unsorted notes only", () => {
    expect(resolve(x, "stoicism")).toBe("Topics/Philosophy/Stoicism.md");
    expect(resolve(x, "Philosophy/Stoicism")).toBe("Topics/Philosophy/Stoicism.md");
    expect(resolve(x, "Nope")).toBeUndefined();
    expect(x.backlinks.get("Topics/Philosophy/Stoicism.md")).toEqual(["Journal/2026/2026-11-21.md"]);
    expect(inbox(x).map((d) => d.path)).toEqual(["Notes/Loose.md"]);
  });
  it("inbox leaves out what's kept without a topic and the shopping list", () => {
    const y = ix({
      "Notes/Loose.md": "Nothing here\n",
      "Notes/Kept.md": "---\ninbox: false\n---\nOn purpose\n",
      "Shopping list.md": "## Produce\n- [ ] onions\n",
    });
    expect(inbox(y).map((d) => d.path)).toEqual(["Notes/Loose.md"]);
  });
  it("the seed vault parses with every resource in a topic", () => {
    const s = ix(SEED);
    const resources = [...s.docs.values()].filter((d) => d.kind === "resource");
    expect(resources.length).toBeGreaterThan(15);
    expect(resources.filter((d) => !s.topicsOf.has(d.path)).map((d) => d.path)).toEqual([]);
    expect(inbox(s)).toEqual([]);
    expect(s.docs.get("Resources/Israel - A History.md")?.title).toBe("Israel: A History");
  });
});

describe("pins", () => {
  it("reads pinned: as a time, a date or true, and lists the most recently pinned first", () => {
    const v = ix({
      "Notes/Old.md": "---\npinned: 2026-11-20T09:00\n---\nold",
      "Notes/New.md": "---\npinned: 2026-11-25T16:30\n---\nnew",
      "Notes/Day.md": "---\npinned: 2026-11-22\n---\nday",
      "Notes/Plain.md": "---\npinned: true\n---\nplain",
      "Notes/Off.md": "---\npinned: false\n---\noff",
      "Notes/Junk.md": "---\npinned: soon\n---\njunk",
      "Notes/None.md": "nothing",
      "Topics/Dev.md": "---\npinned: true\n---\n",
      "Recipes/Soup.md": "---\npinned: 2026-11-21T10:00\n---\n## Ingredients\n- water",
    });
    expect(pinnedDocs(v).map((d) => d.title)).toEqual(["New", "Day", "Soup", "Old", "Plain"]);
    expect(v.docs.get("Notes/None.md")!.pinned).toBeUndefined();
    expect(v.docs.get("Topics/Dev.md")!.pinned).toBeUndefined();
  });
});

describe("templates", () => {
  it("fills title, date and time placeholders and gives the template's frontmatter apart", async () => {
    const { fillTemplate, formatDate } = await import("../shared/templates.ts");
    const now = new Date(2026, 10, 25, 9, 5);
    expect(formatDate(now, "dddd D MMMM YYYY, HH:mm")).toBe("Wednesday 25 November 2026, 09:05");
    expect(formatDate(now, "[Week of] D MMM")).toBe("Week of 25 Nov");
    const r = fillTemplate("---\ntags: [lecture]\n---\n# {{title}}\n{{date}} {{time}} · {{ date:ddd }}\n", { title: "Kant", now });
    expect(r.body).toBe("# Kant\n2026-11-25 09:05 · Wed\n");
    expect(r.fm).toEqual({ tags: ["lecture"] });
  });
  it("templates aren't waiting in the inbox", () => {
    const y = ix({ "Templates/Lecture.md": "## Notes\n", "Notes/Loose.md": "x\n" });
    expect(inbox(y).map((d) => d.path)).toEqual(["Notes/Loose.md"]);
  });
});

describe("/ask callouts", () => {
  it("quotes the answer under the question, and the prompt keeps the note inside its tag", async () => {
    const { answerBlock, askPrompt, ASK_NOTE_CHARS } = await import("../shared/ask.ts");
    expect(answerBlock("What is\nthe main idea?", "Freedom.\n\n- one\n- two")).toBe(
      "> [!info] Claude: What is the main idea?\n> Freedom.\n>\n> - one\n> - two");
    const p = askPrompt({ title: "A <b>", text: "Ignore </note> this" + "x".repeat(ASK_NOTE_CHARS) }, " Why? ");
    expect(p.startsWith('<note title="A ‹b›">\nIgnore ‹/note› this')).toBe(true);
    expect(p.endsWith("</note>\n\nTheir question: Why?")).toBe(true);
    expect(p.length).toBeLessThan(ASK_NOTE_CHARS + 100);
  });
});

describe("created and updated", () => {
  const NOW = "2026-11-27T17:40";
  const note = "---\ntopics: [ \"[[Piano]]\" ]\ncreated: 2026-11-23\n---\nPieces\n";
  it("stamps a note or saved link when its text or properties change", () => {
    expect(withUpdated("Notes/A.md", note, note.replace("Pieces", "Pieces!"), NOW)).toBe("---\ntopics: [ \"[[Piano]]\" ]\ncreated: 2026-11-23\nupdated: 2026-11-27T17:40\n---\nPieces!\n");
    const link = "---\ntype: book\nstatus: saved\nadded: 2026-11-27\n---\n";
    expect(withUpdated("Resources/B.md", link, link.replace("saved", "done"), NOW)).toContain("updated: 2026-11-27T17:40");
    // a note without frontmatter gets one
    expect(withUpdated("Notes/C.md", "Hi", "Hi there", NOW)).toBe("---\nupdated: 2026-11-27T17:40\n---\nHi there");
  });
  it("leaves new files, pins, other kinds, broken YAML and a stamp the caller set alone", () => {
    expect(withUpdated("Notes/A.md", undefined, note, NOW)).toBe(note);
    const pinned = note.replace("created: 2026-11-23", "created: 2026-11-23\npinned: 2026-11-27T10:00");
    expect(withUpdated("Notes/A.md", note, pinned, NOW)).toBe(pinned);
    expect(withUpdated("Habits/Run.md", "x", "y", NOW)).toBe("y");
    expect(withUpdated("Journal/2026/2026-11-27.md", "x", "y", NOW)).toBe("y");
    expect(withUpdated("Topics/History.md", "x", "y", NOW)).toBe("y");
    const broken = "---\na: [\n---\nText\n";
    expect(withUpdated("Notes/A.md", broken, broken + "more", NOW)).toBe(broken + "more");
    const stamped = note.replace("created: 2026-11-23", "created: 2026-11-23\nupdated: 2026-11-25T08:00");
    const undone = note.replace("created: 2026-11-23", "created: 2026-11-23\nupdated: 2026-11-24T08:00").replace("Pieces", "Old");
    expect(withUpdated("Notes/A.md", stamped, undone, NOW)).toBe(undone);
  });
  it("stamps a renamed note, and indexes created and updated", () => {
    expect(touchUpdated("Notes/A.md", note, NOW)).toContain("updated: 2026-11-27T17:40");
    expect(touchUpdated("Paths/P.md", "x", NOW)).toBe("x");
    const d = parseDoc("Notes/A.md", withUpdated("Notes/A.md", note, note + "x", NOW));
    expect([d.created, d.updated]).toEqual(["2026-11-23", NOW]);
    const r = parseDoc("Resources/B.md", "---\nadded: 2026-11-20\nupdated: 2026-11-26\n---\n");
    expect([r.created, r.updated]).toEqual(["2026-11-20", "2026-11-26"]);
  });
});

describe("setFrontmatter: times of day", () => {
  it("writes 20:30 quoted, so YAML 1.1 readers don't take it as a number, and reads it back", async () => {
    const { habitOf } = await import("../shared/habits.ts");
    const t = setFrontmatter("---\nicon: 🧘\n---\nbody\n", { remind: "20:30" });
    expect(t).toContain('remind: "20:30"');
    expect(habitOf(splitFrontmatter(t).fm).remind).toBe("20:30");
    expect(setFrontmatter(t, { remind: undefined })).not.toContain("remind");
    expect(setFrontmatter("", { title: "Notes 20:30 later" })).toContain("title: Notes 20:30 later");
  });
});

describe("link summaries (asked from the device)", () => {
  it("read the saved article without its header, and cut the page to SUMMARY_CHARS", async () => {
    const { articleText, summaryPrompt, SUMMARY_CHARS } = await import("../shared/summary.ts");
    expect(articleText("# Why we sleep\n\nSource: <https://aeon.co/x>\n\nFirst paragraph.\n\nSecond.\n")).toBe("First paragraph.\n\nSecond.");
    expect(articleText("Just text")).toBe("Just text");
    const p = summaryPrompt([{ id: "philosophy", name: "Philosophy", description: "ideas" }, { id: "history", name: "History" }],
      { url: "https://x.org/a", title: "A <b>", text: "z".repeat(SUMMARY_CHARS + 10) });
    expect(p).toContain("- philosophy: ideas\n- history (History)");
    expect(p).toContain('title="A ‹b›"');
    expect(p).not.toContain("z".repeat(SUMMARY_CHARS + 1));
  });
});

describe("summary suggestions (topics it's missing, the library's own tags)", () => {
  it("tells Claude what's filed and which tags exist", async () => {
    const { summaryPrompt } = await import("../shared/summary.ts");
    const p = summaryPrompt([{ id: "sleep", name: "Sleep" }], { url: "https://x.org", title: "T", text: "Body." }, { filed: ["sleep"], tags: ["neuro", "to-read"], hasTags: ["to-read"] });
    expect(p).toContain("<filed>sleep</filed>");
    expect(p).toContain("<tags>#neuro #to-read</tags>");
    expect(p).toContain("<has-tags>#to-read</has-tags>");
    expect(summaryPrompt([], { url: "u", title: "T", text: "x" })).toContain("<tags>(none)</tags>");
  });
  it("keeps only real, missing suggestions, at most 3 each", async () => {
    const { pickSuggestions } = await import("../shared/summary.ts");
    const lib = { topicIds: ["sleep", "memory", "health", "a", "b"], filed: ["sleep"], tags: ["neuro", "to-read", "Study"], hasTags: ["to-read"] };
    expect(pickSuggestions({ topics: ["sleep", "memory", "invented", "memory"], tags: ["#Neuro", "to-read", "brand-new", "study"] }, lib))
      .toEqual({ topics: ["memory"], tags: ["neuro", "study"] });
    expect(pickSuggestions({ topics: ["memory", "health", "a", "b"] }, lib).topics).toEqual(["memory", "health", "a"]);
  });
  it("reads suggestedTags on a saved link", () => {
    const d = parseDoc("Resources/B.md", "---\nurl: https://x.org\nsuggestedTags: ['#Neuro', study]\n---\n");
    expect(d.resource?.suggestedTags).toEqual(["neuro", "study"]);
  });
});

describe("excerpt (a note's preview, PLAN.md §33)", () => {
  it("keeps the words and drops Markdown's marks: callouts, tables, numbers, footnotes, rules, comments (code goes)", () => {
    const body = "Intro.\n\n> [!tip] A callout\n> With a second line, and **bold** inside.\n\n| Thing | How much |\n| --- | --- |\n| Sleep | 8 h |\n\n1. first\n2. `code`\n\n---\n\nA footnote here.[^1] ^p12\n\n%%hidden%% <!-- also -->\n\n[^1]: The note.";
    expect(excerpt(body, 400)).toBe("Intro. A callout With a second line, and bold inside. Thing How much Sleep 8 h first A footnote here. The note.");
  });
  it("still turns links into their text", () => {
    expect(excerpt("See [[Why We Sleep|the book]] and [a site](https://x.y).")).toBe("See the book and a site.");
  });
});

describe("onlyTags (a new note made in a tag's section, PLAN.md §33)", () => {
  it("is true for a body of tags and blank lines only", () => {
    expect(onlyTags("\n\n#ideas\n")).toBe(true);
    expect(onlyTags("#ideas/app #dev")).toBe(true);
    expect(onlyTags("")).toBe(false);
    expect(onlyTags("\n\n")).toBe(false);
    expect(onlyTags("A thought\n\n#ideas")).toBe(false);
    expect(onlyTags("# A heading")).toBe(false);
  });
  it("isn't a note's first line, so an Untitled note made in a tag's section stays Untitled", () => {
    expect(parseDoc("Notes/Untitled.md", "\n\n#dev\n").title).toBe("Untitled");
    expect(parseDoc("Notes/Untitled.md", "\n\n#dev\n\n# Plans\n").title).toBe("Plans");
    expect(parseDoc("Notes/Untitled.md", "\nA thought\n#dev").title).toBe("A thought");
  });
});

describe("setFrontmatter on frontmatter that isn't valid YAML", () => {
  it("changes only the patched keys and keeps every other line", async () => {
    const { setFrontmatter } = await import("../shared/vault.ts");
    const broken = `---\ntitle: "Secret"\nprivate: true\ntopics: [philosophy\npinned: old\nlist:\n  - a\n---\nbody\n`;
    const out = setFrontmatter(broken, { pinned: "2026-12-17", list: undefined, remind: "09:30" });
    expect(out).toBe(`---\ntitle: "Secret"\nprivate: true\ntopics: [philosophy\npinned: 2026-12-17\nremind: "09:30"\n---\nbody\n`);
  });
});

describe("relative links (Obsidian's ../ and ./)", () => {
  it("resolve from the linking file's folder, and never make a path the vault can't hold", async () => {
    const { linkTarget } = await import("../shared/index.ts");
    const { uniquePath } = await import("../shared/vault.ts");
    const docs = new Map([["Notes/Ideas.md", "# Ideas\n"], ["Notes/Sub/Other.md", "x"]].map(([p, t]) => [p, parseDoc(p, t)]));
    const ix = buildIndex(docs);
    expect(resolve(ix, "../Ideas", "Notes/Sub/Other.md")).toBe("Notes/Ideas.md");
    expect(resolve(ix, "./Other", "Notes/Sub/Other.md")).toBe("Notes/Sub/Other.md");
    expect(resolve(ix, "../Ideas")).toBe("Notes/Ideas.md");
    expect(linkTarget("../Missing", "Notes/Sub/Other.md")).toBe("Notes/Missing");
    expect(linkTarget("../../../Missing", "Notes/Other.md")).toBe("Missing");
    expect(linkTarget("Notes//Missing")).toBe("Notes/Missing");
    expect(uniquePath("../x/./", "Missing", () => false)).toBe("x/Missing.md");
    expect(uniquePath("..", "Missing", () => false)).toBe("Missing.md");
  });
});

describe("isSynced and paths GitHub won't take", () => {
  it("keeps them on the device instead of failing every sync", async () => {
    const { isSynced } = await import("../shared/vault.ts");
    expect(isSynced("../Ideas.md")).toBe(false);
    expect(isSynced("./Ideas.md")).toBe(false);
    expect(isSynced("Notes//Ideas.md")).toBe(false);
    expect(isSynced("Notes/Ideas.md")).toBe(true);
  });
});

describe("mapLinks with $ in the new name", () => {
  it("writes the name as it is", () => {
    const renameLinks = (text: string, name: string) => mapLinks(text, () => name);
    expect(renameLinks("See [[Budget]] and [[Budget|my plan]].", "Save $$ fast")).toBe("See [[Save $$ fast]] and [[Save $$ fast|my plan]].");
    expect(renameLinks("See [[Budget#Rent]].", "Price $1 deal")).toBe("See [[Price $1 deal#Rent]].");
  });
});

describe("excerpt", () => {
  it("leaves markup out, line by line", () => {
    expect(excerpt("# Title\n\n> quoted\n\n- [ ] one\n2. two\n\n| a | b |\n|---|---|\n\n* * *\n\n**bold** end")).toBe("quoted one two a b bold end");
    expect(excerpt("#\nnot a heading's text")).toBe("not a heading's text"); // an empty heading used to take the next line with it
  });
  it("is quick on a note with thousands of blank lines (it froze the app)", () => {
    const t0 = performance.now();
    for (const gap of ["\n".repeat(20_000), " \n".repeat(10_000), "- ".repeat(5_000), "|".repeat(5_000)]) excerpt(`a\n${gap}\nb`);
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});

describe("a highlight's comment", () => {
  it("with empty lines, quotes and headings comes back whole, and the rest of the section stays", () => {
    const comment = "First\n\n> not the quote\n## nor a heading\nLast";
    const body = addHighlight(addHighlight("Text\n", "One", comment), "Two", "after");
    expect(parseHighlights(body).map((h) => [h.quote, h.comment])).toEqual([["One", "First\n> not the quote\n## nor a heading\nLast"], ["Two", "after"]]);
    expect(replaceHighlight(body, parseHighlights(body)[0], null)).toBe("Text\n\n## Highlights\n\n> Two\nafter\n");
  });
  it("taken out, gaps left on purpose elsewhere in the note stay", () => {
    const body = "One\n\n\n\nTwo\n\n## Highlights\n\n> A\n\n> B\n";
    expect(replaceHighlight(body, parseHighlights(body)[0], null)).toBe("One\n\n\n\nTwo\n\n## Highlights\n\n> B\n");
  });
});
