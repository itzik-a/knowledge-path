import { describe, expect, it } from "vitest";
import {
  authorKeys, bookPatch, cleanAuthor, coreDataDate, kindleWhere, myCollections, pdfTitle, planBooks, readAppleAnnotations,
  readAppleCollections, readAppleRows, readKindleItems, readKindleNotebook, shelfIds, titleKey, withHighlights, highlightKey, mergeSeen, readSeen, writeSeen, type Shelved, type SourceBook,
} from "../shared/bookimport.ts";
import { parseHighlights } from "../shared/vault.ts";

const TODAY = "2026-12-16";
const kindle = (o: Partial<SourceBook> & { id: string; title: string }): SourceBook => ({ source: "kindle", ...o });

describe("readers", () => {
  it("reads Kindle's library items", () => {
    const books = readKindleItems([
      { asin: "B00JXN5A4E", title: "Meditations", authors: ["Aurelius, Marcus:"], percentageRead: 42.4, productUrl: "https://m.media-amazon.com/images/I/x.jpg", resourceType: "EBOOK", originType: "PURCHASE" },
      { asin: "B0SAMPLE", title: "A Sample", authors: ["Someone"], percentageRead: 0, resourceType: "EBOOK_SAMPLE" },
      { asin: "", title: "No id" },
      null,
    ]);
    expect(books).toEqual([
      { source: "kindle", id: "B00JXN5A4E", title: "Meditations", author: "Marcus Aurelius", progress: 42, cover: "https://m.media-amazon.com/images/I/x.jpg", sample: false },
      { source: "kindle", id: "B0SAMPLE", title: "A Sample", author: "Someone", progress: 0, cover: undefined, sample: true },
    ]);
  });

  it("cleans authors", () => {
    expect(cleanAuthor(["Aurelius, Marcus:", "Hays, Gregory:"])).toBe("Marcus Aurelius; Gregory Hays");
    expect(cleanAuthor("Rudolf Steiner")).toBe("Rudolf Steiner");
    expect(cleanAuthor([])).toBeUndefined();
  });

  it("reads Apple Books rows", () => {
    // 2026-11-20 12:00 UTC in Core Data seconds
    const finishedAt = Date.UTC(2026, 10, 20, 12) / 1000 - 978307200;
    const books = readAppleRows([
      { id: "ABC123", title: "The Stranger", author: "Albert Camus", progress: 1, finished: 1, finishedAt, kind: 1, sample: 0 },
      { id: 12345, title: "Siddhartha", author: "Hermann Hesse", progress: 0.374, finished: null, kind: 1, sample: 0 },
      { id: "PDF1", title: "A PDF", progress: 0.5, kind: 3 },
      { id: "AUD1", title: "An audiobook", progress: 0.5, kind: 6 },
      { id: "S1", title: "Sampled", progress: 0, sample: 1, kind: 1 },
    ]);
    expect(books.map((b) => [b.id, b.progress, b.finished, b.finishedOn, b.sample])).toEqual([
      ["ABC123", 100, true, "2026-11-20", false],
      ["12345", 37, false, undefined, false],
      ["S1", 0, false, undefined, true],
    ]);
  });

  it("takes PDFs only from the chosen collection, and they come in unopened", () => {
    const shelves = readAppleCollections([
      { book: "PDF1", collection: "PDF Books", collectionId: "6F1C2E8A-1111-2222-3333-444455556666" },
      { book: "PDF2", collection: "PDFs", collectionId: "com.apple.iBooks.collection.PDFs" },
      { book: "PDF2", collection: "Work", collectionId: null },
      { book: "ABC123", collection: "PDF books", collectionId: "AAAA" },
      { book: "", collection: "Nameless" },
    ]);
    expect(shelves.filter((s) => !s.mine).map((s) => s.collection)).toEqual(["PDFs"]);
    expect(myCollections(shelves)).toEqual([{ name: "PDF Books", count: 2 }, { name: "Work", count: 1 }]);
    const ids = shelfIds(shelves, "  pdf   books ");
    expect([...ids]).toEqual(["PDF1", "ABC123"]);
    expect(shelfIds(shelves, "")).toEqual(new Set());
    expect(shelfIds(shelves, "PDFs")).toEqual(new Set()); // Books' own collection, not mine

    const rows = [
      { id: "PDF1", title: "Some_Great_Book-2019.pdf", progress: 0, kind: 3 },
      { id: "PDF2", title: "A paper.pdf", progress: 0.5, kind: 3 },
      { id: "ABC123", title: "The Stranger", progress: 0, kind: 1 },
    ];
    expect(readAppleRows(rows).map((b) => b.id)).toEqual(["ABC123"]);
    const books = readAppleRows(rows, ids);
    expect(books.map((b) => [b.id, b.title, b.pdf, b.chosen])).toEqual([
      ["PDF1", "Some Great Book-2019", true, true],
      ["ABC123", "The Stranger", undefined, undefined],
    ]);
    // the PDF I chose comes in unopened (as Saved); an unopened EPUB still waits for "Books you haven't started"
    const plan = planBooks(books, [], { today: TODAY });
    expect(plan.create.map((c) => [c.book.id, c.patch.status])).toEqual([["PDF1", "saved"]]);
    expect(plan.unread).toBe(1);
    expect(pdfTitle("report.PDF")).toBe("report");
  });

  it("reads Core Data dates", () => {
    expect(coreDataDate(0)).toBeUndefined();
    expect(coreDataDate(null)).toBeUndefined();
    expect(coreDataDate(Date.UTC(2024, 0, 15, 12) / 1000 - 978307200)).toBe("2024-01-15");
  });
});

describe("matching", () => {
  it("keys titles without subtitles, editions and articles", () => {
    expect(titleKey("The Meditations: A New Translation (Modern Library)")).toBe("meditations");
    expect(titleKey("Meditations")).toBe("meditations");
    expect(titleKey("Sapiens - A Brief History of Humankind")).toBe("sapiens");
    expect(titleKey("Ha-Lev [Hebrew Edition]")).toBe("ha lev");
  });

  it("keys authors by name and surname", () => {
    const k = authorKeys("Aurelius, Marcus");
    expect(k.has("marcus aurelius")).toBe(true);
    expect(k.has("aurelius")).toBe(true);
  });

  const shelf: Shelved[] = [
    { path: "Resources/Meditations.md", title: "Meditations", fm: { type: "book", author: "Marcus Aurelius", status: "next" } },
    { path: "Resources/Meditations (article).md", title: "Meditations (article)", fm: { type: "article", url: "https://x" } },
    { path: "Resources/Linked.md", title: "Linked", fm: { type: "book", kindle: "B0LINKED", status: "done", finished: "2025-01-01" } },
  ];

  it("links a book saved by hand by title and author, and keeps a done one done", () => {
    const plan = planBooks([
      kindle({ id: "B1", title: "Meditations: A New Translation", author: "Marcus Aurelius", progress: 30 }),
      kindle({ id: "B0LINKED", title: "Renamed by me", progress: 12 }),
    ], shelf, { today: TODAY });
    expect(plan.create).toEqual([]);
    expect(plan.update).toEqual([
      { book: expect.anything(), path: "Resources/Meditations.md", patch: { kindle: "B1", status: "in-progress", progress: 30 } },
    ]);
    expect(plan.same).toBe(1); // done stays done, its progress left alone
  });

  it("doesn't match a different author", () => {
    const plan = planBooks([kindle({ id: "B2", title: "Meditations", author: "René Descartes", progress: 5 })], shelf, { today: TODAY });
    expect(plan.update).toEqual([]);
    expect(plan.create).toHaveLength(1);
  });

  it("creates started books, leaves unread ones and samples out unless asked", () => {
    const books = [
      kindle({ id: "N1", title: "New and read", author: "A", progress: 100, added: "2026-01-02" }),
      kindle({ id: "N2", title: "Never opened", author: "B", progress: 0 }),
      kindle({ id: "N3", title: "Sample", sample: true, progress: 10 }),
      kindle({ id: "N1", title: "New and read", author: "A", progress: 100 }), // a repeat
    ];
    const plan = planBooks(books, [], { today: TODAY });
    expect(plan.create.map((c) => c.patch)).toEqual([
      { type: "book", author: "A", image: undefined, status: "done", progress: 100, started: undefined, finished: undefined, added: "2026-01-02", kindle: "N1" },
    ]);
    expect(plan.unread).toBe(1);
    expect(plan.samples).toBe(1);
    const all = planBooks(books, [], { today: TODAY, unread: true });
    expect(all.create.map((c) => [c.book.id, c.patch.status, c.patch.added])).toEqual([["N1", "done", "2026-01-02"], ["N2", "saved", TODAY]]);
  });

  it("only moves the status forward and fills what's missing", () => {
    const b: SourceBook = { source: "apple-books", id: "A1", title: "X", author: "Y", progress: 100, finished: true, finishedOn: "2026-12-01" };
    expect(bookPatch(b, { type: "book", author: "Y", status: "in-progress", progress: 80, applebooks: "A1" })).toEqual({ status: "done", finished: "2026-12-01" });
    expect(bookPatch({ ...b, progress: 20, finished: false, finishedOn: undefined }, { type: "book", author: "Y", status: "done", applebooks: "A1" })).toEqual({});
    expect(bookPatch({ ...b, progress: 20, finished: false }, { type: "book", status: "in-progress", progress: 10, applebooks: "A1", author: "Mine" })).toEqual({ progress: 20 });
    expect(bookPatch({ ...b, progress: 0, finished: false }, { type: "book", author: "Y", status: "next", applebooks: "A1" })).toEqual({});
  });
});

describe("highlights", () => {
  it("reads Apple annotations", () => {
    expect(readAppleAnnotations([
      { book: "A1", quote: "  You have power over your mind.\r\n", note: "", chapter: "Book 1" },
      { book: "A1", quote: "", note: "a bookmark" },
    ])).toEqual([{ source: "apple-books", book: "A1", quote: "You have power over your mind.", where: "Book 1", note: undefined }]);
  });

  it("reads Kindle's notebook places", () => {
    expect(kindleWhere("Yellow highlight | Location: 1,234")).toBe("loc. 1234");
    expect(kindleWhere("Blue highlight | Page: 56")).toBe("p. 56");
    expect(kindleWhere("Note")).toBeUndefined();
    expect(readKindleNotebook("B1", [{ quote: "Q", where: "Location: 12", note: "mine" }, { quote: " " }])).toEqual([{ source: "kindle", book: "B1", quote: "Q", where: "loc. 12", note: "mine" }]);
  });

  it("adds only highlights the page doesn't have", () => {
    const body = "My notes.\n\n## Highlights\n\n> You have  power over your mind\nloc. 3\n";
    const { body: out, added } = withHighlights(body, [
      { source: "kindle", book: "B", quote: "you have power over your mind", where: "loc. 3" },
      { source: "kindle", book: "B", quote: "The best revenge is not to be like that.", where: "loc. 90", note: "yes" },
      { source: "kindle", book: "B", quote: "The best revenge is not to be like that.", where: "loc. 90" },
    ]);
    expect(added).toBe(1);
    expect(parseHighlights(out).map((h) => [h.quote, h.comment])).toEqual([
      ["You have  power over your mind", "loc. 3"],
      ["The best revenge is not to be like that.", "loc. 90\nyes"],
    ]);
  });

  it("keeps a highlight I deleted from coming back", () => {
    const hl = (quote: string) => ({ source: "kindle" as const, book: "B1", quote });
    const seen = new Set([highlightKey("Deleted  in the APP")]);
    const { body, added } = withHighlights("", [hl("deleted in the app"), hl("A new one")], seen);
    expect(added).toBe(1);
    expect(body).toContain("> A new one");
    expect(body).not.toContain("deleted");
    expect(highlightKey("a  b")).toBe(highlightKey("A B"));
    expect(highlightKey("a b")).not.toBe(highlightKey("a c"));
  });

  it("writes the record one book a line, and merges two devices' as one", () => {
    const m = readSeen(null);
    m.set("kindle:B2", new Set(["y", "x"]));
    m.set("applebooks:A1", new Set(["z"]));
    m.set("kindle:EMPTY", new Set());
    const text = writeSeen(m);
    expect(text).toBe('{\n  "applebooks:A1": ["z"],\n  "kindle:B2": ["x","y"]\n}\n');
    expect([...readSeen(text).get("kindle:B2")!]).toEqual(["x", "y"]);
    expect(readSeen("not json").size).toBe(0);
    const theirs = writeSeen(new Map([["kindle:B2", new Set(["w"])], ["kindle:B3", new Set(["v"])]]));
    expect(readSeen(mergeSeen("", text, theirs))).toEqual(new Map([
      ["applebooks:A1", new Set(["z"])], ["kindle:B2", new Set(["x", "y", "w"])], ["kindle:B3", new Set(["v"])],
    ]));
  });
});

describe("Kindle hosts", () => {
  it("takes only Kindle's own reader origins", async () => {
    const { isKindleOrigin } = await import("../shared/bookimport.ts");
    expect(isKindleOrigin("https://read.amazon.com")).toBe(true);
    expect(isKindleOrigin("https://read.amazon.co.uk")).toBe(true);
    expect(isKindleOrigin("https://read.amazon.evil.com")).toBe(false);
    expect(isKindleOrigin("http://read.amazon.com")).toBe(false);
    expect(isKindleOrigin("https://read.amazon.com:8443")).toBe(false);
  });
});
