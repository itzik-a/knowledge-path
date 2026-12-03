import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc, type Index } from "../shared/index.ts";
import { canMakeCards, cardSource, cardsPrompt, draftLine } from "../shared/cardmaker.ts";

const files: Record<string, string> = {
  "Notes/Control.md": "The dichotomy of control.\n\n## Cards\n\nWhat is up to us?::Our judgements\n",
  "Resources/Meditations.md": "---\ntype: book\nauthor: Marcus Aurelius\nsummary: Stoic notes to himself.\narticle: .hub/articles/Meditations.md\n---\nReread book 2.\n",
  ".hub/articles/Meditations.md": "Begin the morning by saying to thyself.",
  "Resources/Lecture.md": "---\ntype: book\nurl: https://rsarchive.org/Lectures/GA001/x.html\n---\n",
  "Paths/Stoa.md": "Start here.\n\n## Stage 1 · Basics\nWhy first.\n- [ ] [[Meditations]]\n- [ ] [[Control]]\n\n## Stage 2 · More\n- [ ] Seneca\n\n## Cards\n\nOld?::Yes\n",
  "Notes/Locked.md": "---\nprivate: true\n---\nSecret.",
};
const ix = (): Index => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)])));
const read = (p: string) => files[p];

describe("what Claude reads to make cards", () => {
  it("a note without its cards, which go along as ones it has", () => {
    const i = ix();
    const s = cardSource(i, i.docs.get("Notes/Control.md")!, read)!;
    expect(s.text).toBe("The dichotomy of control.");
    expect(s.have).toEqual(["What is up to us?::Our judgements"]);
    expect(cardsPrompt(s, false)).toContain("- What is up to us?::Our judgements");
  });

  it("a saved link with its summary and saved article; never an rsarchive.org one", () => {
    const i = ix();
    const s = cardSource(i, i.docs.get("Resources/Meditations.md")!, read)!;
    expect(s.text).toContain("Summary: Stoic notes to himself.");
    expect(s.text).toContain("Begin the morning");
    expect(canMakeCards(i.docs.get("Resources/Lecture.md"))).toBe(false);
  });

  it("one stage of a path, with what its steps link to", () => {
    const i = ix();
    const s = cardSource(i, i.docs.get("Paths/Stoa.md")!, read, 0)!;
    expect(s.title).toBe("Stoa · Stage 1 · Basics");
    expect(s.text).toContain("About the path: Start here.");
    expect(s.text).toContain('<linked title="Meditations" kind="book">');
    expect(s.text).toContain("The dichotomy of control.");
    expect(s.text).not.toContain("Seneca");
    expect(s.have).toEqual(["Old?::Yes"]);
  });

  it("turns drafts into lines, dropping half cards", () => {
    expect(draftLine({ type: "qa", question: " Why? ", answer: "Because." })).toBe("Why?::Because.");
    expect(draftLine({ type: "qa", question: "Why?", answer: "" })).toBeNull();
    expect(draftLine({ type: "cloze", text: "The ==obstacle== is the way." })).toBe("The ==obstacle== is the way.");
    expect(draftLine({ type: "cloze", text: "No marks." })).toBeNull();
    expect(cardsPrompt({ title: "T", kind: "note", text: "x", have: [] }, true)).toContain("harder cards");
  });
});
