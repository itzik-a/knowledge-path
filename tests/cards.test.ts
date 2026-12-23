import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc, type Doc } from "../shared/index.ts";
import { addPageCards, cardKey, cardLine, clozeParts, collectCards, dueByDay, isCloze, mergeCards, parseCardLine, parseCards, parsePageCards, qaKey, removePageCard, reviewQueue, withoutCards, writeCards, type CardRec } from "../shared/cards.ts";

const ix = (files: Record<string, string>) => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));
const rec = (o: Partial<CardRec> = {}): CardRec => ({ src: "Resources/M.md", added: "2026-11-26", at: 1, ...o });
const srs = (due: number, state: 0 | 1 | 2 | 3 = 2) => ({ due, stability: 3, difficulty: 5, elapsed_days: 0, scheduled_days: 3, learning_steps: 0, reps: 1, lapses: 0, state });

describe("cards", () => {
  it("keys a highlight by its text, ignoring cloze marks and spacing", () => {
    expect(cardKey("The obstacle is the way")).toBe(cardKey("The ==obstacle== is  the\nway"));
    expect(cardKey("The obstacle is the way")).not.toBe(cardKey("The obstacle is a way"));
  });

  it("splits clozes", () => {
    expect(clozeParts("The ==obstacle== is the ==way==.")).toEqual([
      { text: "The " }, { text: "obstacle", hidden: true }, { text: " is the " }, { text: "way", hidden: true }, { text: "." },
    ]);
    expect(isCloze("no marks here")).toBe(false);
    expect(clozeParts("a == b")).toEqual([{ text: "a == b" }]);
  });

  it("reads and writes one card a line; bad files read as none", () => {
    const m = { b: rec(), a: rec({ srs: srs(5) }) };
    const text = writeCards(m);
    expect(text.split("\n")[2]).toMatch(/^ {4}"a": /);
    expect(parseCards(text)).toEqual(m);
    expect(parseCards("{oops")).toEqual({});
    expect(parseCards(writeCards({}))).toEqual({});
  });

  it("merges two devices card by card: the newer change wins, an edit beats a removal", () => {
    const base = writeCards({ a: rec(), b: rec(), c: rec() });
    const mine = writeCards({ a: rec({ at: 5, srs: srs(9) }), b: rec(), d: rec({ at: 3 }) }); // reviewed a, removed c, added d
    const theirs = writeCards({ a: rec({ at: 4, srs: srs(7) }), b: rec({ at: 6, srs: srs(8) }), c: rec({ at: 6, srs: srs(1) }) });
    expect(parseCards(mergeCards(base, mine, theirs))).toEqual({
      a: rec({ at: 5, srs: srs(9) }), b: rec({ at: 6, srs: srs(8) }), c: rec({ at: 6, srs: srs(1) }), d: rec({ at: 3 }),
    });
  });

  it("finds each card's highlight, even after the file was renamed; lost ones are reported", () => {
    const v = ix({ "Resources/Moved.md": "---\nurl: x\n---\n## Highlights\n\n> The ==obstacle== is the way\nMy comment\n" });
    const k = cardKey("The obstacle is the way");
    const { cards, lost } = collectCards(v, { [k]: rec(), gone: rec() });
    expect(cards).toHaveLength(1);
    expect(cards[0].path).toBe("Resources/Moved.md");
    expect(cards[0].h.comment).toBe("My comment");
    expect(lost).toEqual(["gone"]);
  });

  it("queues due cards (most overdue first) before new ones, new ones capped", () => {
    const c = (key: string, r: CardRec) => ({ key, rec: r, path: "", title: "", h: { quote: "", start: 0, end: 0 } });
    const q = reviewQueue([
      c("later", rec({ srs: srs(500) })), c("due2", rec({ srs: srs(50) })), c("due1", rec({ srs: srs(10) })),
      c("new2", rec({ added: "2026-11-27" })), c("new1", rec({ added: "2026-11-20" })), c("new3", rec({ added: "2026-11-28" })),
    ], 100, 2);
    expect(q.map((x) => x.key)).toEqual(["due1", "due2", "new1", "new2"]);
  });
});

describe("cards written in a page (## Cards)", () => {
  const body = "Notes here.\n\n## Cards\n\nWhat is up to us?::Our judgements\n- Who wrote it?:::Marcus\nThe ==obstacle== is the way.\nJust a line.\n\n## Highlights\n\n> A quote\n";

  it("reads Q::A lines (with a list marker or :::) and clozes, not plain lines", () => {
    const cs = parsePageCards(body);
    expect(cs.map((c) => [c.q, c.a, c.cloze, c.line])).toEqual([
      ["What is up to us?", "Our judgements", undefined, 4],
      ["Who wrote it?", "Marcus", undefined, 5],
      [undefined, undefined, "The ==obstacle== is the way.", 6],
    ]);
    expect(cs[0].key).toBe(qaKey("What is up to us?"));
    expect(cs[2].key).toBe(cardKey("The obstacle is the way."));
    expect(parseCardLine("See https://x.org")).toBeNull();
    expect(parseCardLine("> quoted::no")).toBeNull();
  });

  it("collects them with no record (new, added the page's day) beside highlight cards; records of gone ones are lost", () => {
    const i = ix({ "Notes/S.md": `---\ncreated: 2026-11-01\n---\n${body}` });
    const recs = { [cardKey("A quote")]: rec({ src: "Notes/S.md" }), [qaKey("Who wrote it?")]: rec({ src: "Notes/S.md", srs: srs(5) }), gone: rec() };
    const { cards, lost } = collectCards(i, recs);
    expect(lost).toEqual(["gone"]);
    expect(cards.map((c) => [c.h.quote, !!c.inPage, c.qa?.a])).toEqual([
      ["A quote", false, undefined],
      ["What is up to us?", true, "Our judgements"],
      ["Who wrote it?", true, "Marcus"],
      ["The ==obstacle== is the way.", true, undefined],
    ]);
    const fresh = cards.find((c) => c.qa?.q === "What is up to us?")!;
    expect(fresh.rec).toEqual({ src: "Notes/S.md", added: "2026-11-01", at: 0 });
    expect(cards.find((c) => c.qa?.q === "Who wrote it?")!.rec.srs?.due).toBe(5);
    expect(reviewQueue(cards, 10).length).toBe(4);
  });

  it("adds lines before ## Highlights (or at the end), skipping ones already there; removes one", () => {
    expect(cardLine({ q: "Why\nnow?", a: "Because:: so" })).toBe("Why now?::Because: so");
    expect(cardLine({ cloze: "A ==b==  c" })).toBe("A ==b== c");
    const one = addPageCards("Text.\n\n## Highlights\n\n> q\n", ["Q1::A1", "Q1::A2", "plain"]);
    expect(one).toBe("Text.\n\n## Cards\n\nQ1::A1\n\n## Highlights\n\n> q\n");
    const two = addPageCards(one, ["Q2::A2", "Q1::again"]);
    expect(parsePageCards(two).map((c) => c.q)).toEqual(["Q1", "Q2"]);
    expect(addPageCards("", ["Q::A"])).toBe("## Cards\n\nQ::A\n");
    expect(parsePageCards(removePageCard(two, qaKey("Q1"))).map((c) => c.q)).toEqual(["Q2"]);
    expect(removePageCard(removePageCard(two, qaKey("Q1")), qaKey("Q2"))).toBe("Text.\n\n## Highlights\n\n> q\n");
    expect(withoutCards(body)).toBe("Notes here.\n\n## Highlights\n\n> A quote");
  });

  it("counts the reviews due each day of the week ahead: overdue ones today, new cards left out", () => {
    const now = new Date(2026, 11, 23, 15, 0).getTime();
    const at = (day: number, h: number, m = 0) => ({ rec: rec({ srs: srs(new Date(2026, 11, day, h, m).getTime()) }) });
    const cards = [
      at(20, 9), at(23, 14), at(23, 23, 59), // overdue, due since 14:00, due tonight
      at(24, 0), at(29, 23, 59), // midnight belongs to the day it starts; the seventh day
      at(30, 0), // past the week
      { rec: rec() }, { rec: rec({ srs: srs(now - 1000, 0) }) }, // new
    ];
    expect(dueByDay(cards, now)).toEqual([3, 1, 0, 0, 0, 0, 1]);
    expect(dueByDay([], now)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});
