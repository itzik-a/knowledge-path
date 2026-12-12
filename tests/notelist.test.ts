import { describe, expect, it } from "vitest";
import { parseDoc } from "../shared/index.ts";
import { filterNotes, foldersOf, hasTodo, inSection, isListed, isOther, listDate, notesLayout, sectionCounts, sectionLabel, sortNotes, tagTree, toSection } from "../shared/notelist.ts";

const TODAY = "2026-12-12";
const doc = (path: string, text: string) => parseDoc(path, text);

const docs = [
  doc("Notes/Stoicism.md", "---\ncreated: 2026-12-01\nupdated: 2026-12-12T11:40\n---\nSeneca on anger. #philosophy/stoics"),
  doc("Notes/Plato.md", "---\ncreated: 2026-11-02\n---\nThe cave. #philosophy"),
  doc("Notes/Shopping ideas.md", "---\ncreated: 2026-12-12\n---\n- [ ] a lamp\n- [x] a desk"),
  doc("Notes/Code.md", "---\ncreated: 2026-10-01\n---\n```\n- [ ] not a task\n```\n#dev"),
  doc("Notes/Asked/Why.md", "---\ncreated: 2026-12-10\ntags: [asked]\npinned: 2026-12-11T09:00\n---\nAn answer."),
  doc("Locked 1a2b3c4d.md", "---\nprivate: true\ncreated: 2026-12-02\n---\n"),
  doc("Paths/Philosophy roadmap.md", "---\ncreated: 2026-11-27\n---\n- [ ] [[Plato]] #philosophy"),
  doc("Templates/Meeting.md", "# {{title}}\n#meeting"),
  doc("Shopping list.md", "## Produce\n- [ ] 2 onions"),
  doc("Anime.md", "## Watching"),
  doc("Scratchpad.md", "scribbles"),
];

describe("what the Notes tab lists", () => {
  it("lists notes and study paths, and puts paths, templates and the app's notes under Other", () => {
    expect(isListed(doc("Resources/A link.md", "---\nurl: https://x.y\n---\n"))).toBe(false);
    expect(isListed(doc("Journal/2026/2026-12-12.md", "hi"))).toBe(false);
    expect(docs.filter(isOther).map((d) => d.path)).toEqual(["Paths/Philosophy roadmap.md", "Templates/Meeting.md", "Shopping list.md", "Anime.md", "Scratchpad.md"]);
  });
  it("finds unticked tasks outside code", () => {
    expect(hasTodo(docs[2])).toBe(true);
    expect(hasTodo(docs[3])).toBe(false);
    expect(hasTodo(doc("Notes/Done.md", "- [x] all done"))).toBe(false);
    expect(hasTodo(doc("Notes/Numbered.md", "1. [ ] first"))).toBe(true);
  });
  it("counts the sections, leaving Other out of the rest", () => {
    expect(sectionCounts(docs, TODAY)).toEqual({ notes: 6, today: 2, todo: 1, untagged: 2, locked: 1, other: 5 });
    // the shopping list has a task, but it's the app's own note
    expect(inSection(docs[8], "todo", TODAY)).toBe(false);
  });
  it("puts a tag's sub-tags in its section, and folders hold their own notes", () => {
    const tagged = (t: string) => docs.filter((d) => inSection(d, `tag:${t}`, TODAY)).map((d) => d.title);
    expect(tagged("philosophy")).toEqual(["Stoicism", "Plato"]);
    expect(tagged("philosophy/stoics")).toEqual(["Stoicism"]);
    expect(tagged("philo")).toEqual([]);
    expect(docs.filter((d) => inSection(d, "folder:Notes/Asked")).map((d) => d.title)).toEqual(["Why"]);
    expect(docs.filter((d) => inSection(d, "folder:")).length).toBe(4);
  });
});

describe("tags as a tree", () => {
  it("nests #a/b under #a, counting a note once", () => {
    const more = [...docs, doc("Notes/Both.md", "#philosophy #philosophy/stoics/late")];
    const { pinned, rest } = tagTree(more);
    expect(pinned).toEqual([]);
    expect(rest.map((n) => [n.tag, n.count])).toEqual([["asked", 1], ["dev", 1], ["philosophy", 3]]);
    const stoics = rest[2].children[0];
    expect([stoics.tag, stoics.name, stoics.count]).toEqual(["philosophy/stoics", "stoics", 2]);
    expect(stoics.children.map((n) => n.name)).toEqual(["late"]);
  });
  it("leaves Other's tags out", () => {
    expect(tagTree(docs).rest.some((n) => n.tag === "meeting")).toBe(false);
  });
  it("puts pinned tags first, a top-level one only there", () => {
    const { pinned, rest } = tagTree(docs, ["dev", "philosophy/stoics", "gone"]);
    expect(pinned.map((n) => n.tag)).toEqual(["dev", "philosophy/stoics"]);
    expect(rest.map((n) => n.tag)).toEqual(["asked", "philosophy"]);
    expect(rest[1].children.map((n) => n.tag)).toEqual(["philosophy/stoics"]);
  });
});

describe("the list", () => {
  it("lists folders with counts", () => {
    expect(foldersOf(docs)).toEqual([
      { folder: "", count: 4 }, { folder: "Notes", count: 4 }, { folder: "Notes/Asked", count: 1 }, { folder: "Paths", count: 1 }, { folder: "Templates", count: 1 },
    ]);
  });
  it("sorts pinned first, then by the sort", () => {
    const notes = docs.slice(0, 4).concat(docs[4]);
    expect(sortNotes(notes, "updated").map((d) => d.title)).toEqual(["Why", "Stoicism", "Shopping ideas", "Plato", "Code"]);
    expect(sortNotes(notes, "created").map((d) => d.title)).toEqual(["Why", "Shopping ideas", "Stoicism", "Plato", "Code"]);
    expect(sortNotes(notes, "title").map((d) => d.title)).toEqual(["Why", "Code", "Plato", "Shopping ideas", "Stoicism"]);
  });
  it("filters by title and text", () => {
    expect(filterNotes(docs, "CAVE").map((d) => d.title)).toEqual(["Plato"]);
    expect(filterNotes(docs, " ").length).toBe(docs.length);
  });
  it("dates rows as Bear does", () => {
    const now = new Date(2026, 11, 12, 15, 0);
    const at = (fm: string) => listDate(doc("Notes/x.md", `---\n${fm}\n---\n`), "updated", now);
    expect(at("updated: 2026-12-12T11:40")).toBe("11:40");
    expect(at("created: 2026-12-12")).toBe("Today");
    expect(at("updated: 2026-12-11T08:00")).toBe("Yesterday");
    expect(at("updated: 2026-12-08T08:00")).toBe("Tue");
    expect(at("updated: 2026-12-03T08:00")).toBe("3 Dec");
    expect(at("updated: 2025-12-03T08:00")).toBe("3 Dec 2025");
    expect(at("title: none")).toBe("");
    expect(listDate(docs[0], "created", now)).toBe("1 Dec");
  });
  it("names sections and reads saved ones back", () => {
    expect(sectionLabel("todo")).toBe("Todo");
    expect(sectionLabel("tag:philosophy/stoics")).toBe("#philosophy/stoics");
    expect(sectionLabel("folder:")).toBe("Vault");
    expect(toSection("tag:dev")).toBe("tag:dev");
    expect(toSection("folder:Notes")).toBe("folder:Notes");
    expect(toSection("nonsense")).toBe("notes");
    expect(toSection(3)).toBe("notes");
  });
});

describe("the columns", () => {
  it("puts the note beside the list from 900 px, the sections beside from 700 px but 1180 px with a note", () => {
    expect(notesLayout(390)).toEqual({ nav: false, pane: false });
    expect(notesLayout(700)).toEqual({ nav: true, pane: false });
    expect(notesLayout(948)).toEqual({ nav: false, pane: true });
    expect(notesLayout(1238)).toEqual({ nav: true, pane: true });
  });
});
