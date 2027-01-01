// Reading EPUBs (src/lib/epub.ts, shared/epubs.ts): small EPUBs made here with fflate, read with linkedom's DOMParser.
import { describe, expect, it } from "vitest";
import { DOMParser } from "linkedom";
import { strToU8, unzipSync, zipSync } from "fflate";
import { EpubError, chapterText, chapterTitle, flatToc, footnoteOf, isNoteMark, openEpub, readChapter, spineIndexOf, unwrapEpub } from "../src/lib/epub.ts";
import {
  authorKeys, authorName, chapterLink, chapterOf, epubBaseName, epubOf, excerptOf, findInText, firstWordOn, foldForSearch, isEpubName, epubPathFor, mergePlaces, progressOf, readPlaces, resolveHref, rtlLang, titleKey, writePlaces,
} from "../shared/epubs.ts";

Object.assign(globalThis, { DOMParser });

const CONTAINER = `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;

function epub(files: Record<string, string | Uint8Array>): Uint8Array {
  const all: Record<string, Uint8Array> = { mimetype: strToU8("application/epub+zip"), "META-INF/container.xml": strToU8(CONTAINER) };
  for (const [k, v] of Object.entries(files)) all[k] = typeof v === "string" ? strToU8(v) : v;
  return zipSync(all);
}

const OPF3 = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>Meditations &amp; Notes</dc:title>
    <dc:creator id="a1">Marcus Aurelius</dc:creator>
    <dc:creator opf:role="trl" xmlns:opf="http://www.idpf.org/2007/opf">George Long</dc:creator>
    <dc:language>en</dc:language>
    <dc:description>&lt;p&gt;Twelve &lt;i&gt;books&lt;/i&gt;.&lt;/p&gt;</dc:description>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="c1" href="Text/ch%201.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="Text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="img" href="Images/cover.jpg" media-type="image/jpeg" properties="cover-image"/>
    <item id="css" href="style.css" media-type="text/css"/>
  </manifest>
  <spine><itemref idref="c1"/><itemref idref="c2" linear="no"/></spine>
</package>`;

const NAV = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>
  <nav epub:type="landmarks"><ol><li><a href="Text/ch2.xhtml">Not the contents</a></li></ol></nav>
  <nav epub:type="toc"><ol>
    <li><a href="Text/ch%201.xhtml">Book One</a><ol><li><a href="Text/ch%201.xhtml#s2">Part two</a></li></ol></li>
    <li><a href="Text/ch2.xhtml">Book Two</a></li>
  </ol></nav></body></html>`;

const CH1 = `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>x</title><style>p{color:red}</style><script>alert(1)</script></head>
<body><h1 id="top" class="big">First &amp; best</h1><p style="color:red" onclick="evil()">From my <i>grandfather</i> Verus<a epub:type="noteref" href="ch2.xhtml#n1">1</a>.</p>
<p><img src="../Images/cover.jpg" alt="A cover"/><img src="https://tracker.example/x.png"/></p><form><input value="x"/></form><custom-thing>kept text</custom-thing>
<p><a href="https://example.com/a?b=1">out</a> <a href="javascript:alert(1)">bad</a></p><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="../Images/cover.jpg"/></svg></body></html>`;

describe("openEpub", () => {
  const book = openEpub(epub({ "OEBPS/content.opf": OPF3, "OEBPS/nav.xhtml": NAV, "OEBPS/Text/ch 1.xhtml": CH1, "OEBPS/Text/ch2.xhtml": "<html xmlns='http://www.w3.org/1999/xhtml'><body><p id='n1'>A note.</p></body></html>", "OEBPS/Images/cover.jpg": new Uint8Array([1, 2, 3]) }));

  it("reads the metadata", () => {
    expect(book.meta.title).toBe("Meditations & Notes");
    expect(book.meta.authors).toEqual(["Marcus Aurelius"]); // the translator left out
    expect(book.meta.language).toBe("en");
    expect(book.meta.rtl).toBe(false);
    expect(book.meta.description).toBe("Twelve books.");
  });

  it("reads the spine in order, with paths decoded", () => {
    expect(book.spine.map((s) => [s.href, s.linear])).toEqual([["OEBPS/Text/ch 1.xhtml", true], ["OEBPS/Text/ch2.xhtml", false]]);
    expect(book.spine[0].size).toBeGreaterThan(100);
    expect(spineIndexOf(book, "OEBPS/Text/ch2.xhtml#n1")).toBe(1);
  });

  it("reads the contents from nav.xhtml's toc, not the landmarks", () => {
    expect(flatToc(book.toc).map((t) => [t.label, t.href, t.depth])).toEqual([
      ["Book One", "OEBPS/Text/ch 1.xhtml", 0], ["Part two", "OEBPS/Text/ch 1.xhtml#s2", 1], ["Book Two", "OEBPS/Text/ch2.xhtml", 0],
    ]);
    expect(chapterTitle(book, 1)).toBe("Book Two");
  });

  it("finds the cover and its bytes", () => {
    expect(book.cover).toBe("OEBPS/Images/cover.jpg");
    expect([...book.bytes("OEBPS/Images/cover.jpg")!]).toEqual([1, 2, 3]);
  });

  it("cleans a chapter by its allowlist", () => {
    const ch = readChapter(book, book.spine[0].href);
    expect(ch.heading).toBe("First & best");
    expect(ch.html).toContain(`<h1 data-eid="top">First &amp; best</h1>`);
    expect(ch.html).toContain("<i>grandfather</i>");
    expect(ch.html).toContain(`data-href="OEBPS/Text/ch2.xhtml#n1"`);
    expect(ch.html).toContain(`data-etype="noteref"`);
    expect(ch.html).toContain(`<img data-src="OEBPS/Images/cover.jpg" alt="A cover">`);
    expect(ch.html).toContain(`href="https://example.com/a?b=1" target="_blank"`);
    expect(ch.html).toContain("kept text");
    for (const bad of ["script", "alert", "style", "onclick", "color:red", "class=", "tracker.example", "<form", "<input", "javascript:"]) expect(ch.html).not.toContain(bad);
    expect(ch.images).toEqual(["OEBPS/Images/cover.jpg", "OEBPS/Images/cover.jpg"]); // the img, and the SVG cover's image
  });
});

describe("EPUB 2, right to left, and refusals", () => {
  const OPF2 = `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="2.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
    <dc:title>ספר</dc:title><dc:creator opf:file-as="Oz, Amos">Oz, Amos</dc:creator><dc:language>he</dc:language><meta name="cover" content="cv"/></metadata>
    <manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="cv" href="c.png" media-type="image/png"/></manifest>
    <spine toc="ncx"><itemref idref="a"/></spine></package>`;
  const NCX = `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="p1"><navLabel><text>פרק א</text></navLabel><content src="a.html"/><navPoint id="p2"><navLabel><text>Inner</text></navLabel><content src="a.html#x"/></navPoint></navPoint></navMap></ncx>`;

  it("reads toc.ncx, <meta name=cover>, a Hebrew book's direction and a 'Last, First' author", () => {
    const b = openEpub(epub({ "OEBPS/content.opf": OPF2, "OEBPS/toc.ncx": NCX, "OEBPS/a.html": "<html><body><p>שלום</p></body></html>", "OEBPS/c.png": new Uint8Array([9]) }));
    expect(b.meta.rtl).toBe(true);
    expect(b.meta.authors).toEqual(["Amos Oz"]);
    expect(b.cover).toBe("OEBPS/c.png");
    expect(flatToc(b.toc).map((t) => [t.label, t.depth])).toEqual([["פרק א", 0], ["Inner", 1]]);
    expect(readChapter(b, b.spine[0].href).html).toBe("<p>שלום</p>");
  });

  it("refuses what isn't an EPUB and DRM-protected ones", () => {
    expect(() => openEpub(new Uint8Array([1, 2, 3]))).toThrow(EpubError);
    expect(() => openEpub(zipSync({ a: strToU8("x") }))).toThrow(/container/);
    const drm = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#"><enc:EncryptedData><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></enc:EncryptedData></encryption>`;
    expect(() => openEpub(epub({ "OEBPS/content.opf": OPF3, "META-INF/encryption.xml": drm }))).toThrow(/DRM/);
    const fonts = drm.replace("http://www.w3.org/2001/04/xmlenc#aes128-cbc", "http://www.idpf.org/2008/embedding");
    expect(() => openEpub(epub({ "OEBPS/content.opf": OPF3, "META-INF/encryption.xml": fonts }))).not.toThrow();
  });
});

describe("shared/epubs.ts", () => {
  it("finds the word a page starts with, inside a paragraph that began on an earlier page", () => {
    const text = "One two three four five six seven.", at = (w: string) => text.indexOf(w);
    let asked = 0;
    const from = (n: number) => (i: number) => { asked++; return i >= n; };
    expect(firstWordOn(text, from(at("four")))).toBe(at("four"));
    expect(firstWordOn(text, from(at("four") + 1))).toBe(at("five"));
    expect(firstWordOn(text, from(0))).toBe(0);
    expect(firstWordOn(text, from(at("seven")))).toBe(at("seven"));
    expect(firstWordOn(text, from(text.length))).toBe(-1); // it ended before the page
    expect(firstWordOn(" \n ", from(0))).toBe(-1);
    // no spaces: in pieces, never inside a letter of two units
    expect(firstWordOn("吾輩は猫である".repeat(20), from(30))).toBe(40);
    expect(firstWordOn("😀".repeat(50), from(10))).toBe(40);
    // measuring is slow: a long paragraph takes a dozen
    const long = "word ".repeat(5000);
    asked = 0;
    expect(firstWordOn(long, from(12_345))).toBe(12_345);
    expect(asked).toBeLessThan(16);
  });
  it("resolves links inside the zip", () => {
    expect(resolveHref("OEBPS/Text/a.xhtml", "../Images/x%20y.jpg")).toBe("OEBPS/Images/x y.jpg");
    expect(resolveHref("OEBPS/Text/a.xhtml", "b.xhtml#n1")).toBe("OEBPS/Text/b.xhtml#n1");
    expect(resolveHref("OEBPS/Text/a.xhtml", "#n2")).toBe("OEBPS/Text/a.xhtml#n2");
    expect(resolveHref("OEBPS/Text/a.xhtml", "./c.xhtml")).toBe("OEBPS/Text/c.xhtml");
    expect(resolveHref("OEBPS/a.xhtml", "https://x.org/y")).toBe("https://x.org/y");
  });

  it("names, links and chapters", () => {
    expect(epubOf({ epub: "[[EPUBs/Meditations.epub]]" })).toBe("EPUBs/Meditations.epub");
    expect(epubOf({ epub: "[[EPUBs/x.pdf]]" })).toBeUndefined();
    expect(epubPathFor("Meditations.epub", (p) => p === "EPUBs/Meditations.epub")).toBe("EPUBs/Meditations 2.epub");
    const link = chapterLink("EPUBs/M.epub", 7, "Book | Seven [draft]");
    expect(link).toBe("[[EPUBs/M.epub#chapter=7|Book Seven draft]]");
    expect(chapterOf(link)).toBe(7);
    expect(chapterOf("[[PDFs/x.pdf#page=3|p. 3]]")).toBeUndefined();
    expect(authorName("Tolkien, J. R. R.")).toBe("J. R. R. Tolkien");
    expect(authorName("Smith, Jr.")).toBe("Smith, Jr.");
    expect(rtlLang("he-IL")).toBe(true);
    expect(rtlLang("en")).toBe(false);
  });

  it("places: one book a line, merged by the latest, progress by length", () => {
    const a = writePlaces({ "EPUBs/B.epub": { chapter: 2, char: 10, at: 5 }, "EPUBs/A.epub": { chapter: 1, char: 0, at: 9 } });
    expect(a.split("\n")[1]).toMatch(/^"EPUBs\/A\.epub"/);
    const b = writePlaces({ "EPUBs/B.epub": { chapter: 4, char: 0, at: 7 }, "EPUBs/C.epub": { chapter: 0, char: 3, at: 1 } });
    const m = readPlaces(mergePlaces(a, b));
    expect(m["EPUBs/B.epub"].chapter).toBe(4);
    expect(m["EPUBs/A.epub"].chapter).toBe(1);
    expect(Object.keys(m)).toHaveLength(3);
    expect(readPlaces("not json")).toEqual({});
    expect(progressOf([100, 300, 100], 1, 150)).toBeCloseTo(0.5);
    expect(progressOf([100], 0, 500)).toBe(1);
  });
});

describe("a zipped EPUB folder (Apple Books keeps EPUBs as folders; WebKit zips one when it's dropped)", () => {
  const files = { "OEBPS/content.opf": OPF3, "OEBPS/nav.xhtml": NAV, "OEBPS/Text/ch 1.xhtml": CH1, "OEBPS/Text/ch2.xhtml": "<html><body><p>2</p></body></html>" };
  const folder: Record<string, Uint8Array> = {
    "The Book.epub/META-INF/container.xml": strToU8(CONTAINER),
    "The Book.epub/mimetype": strToU8("application/epub+zip"),
    "The Book.epub/iTunesMetadata.plist": strToU8("<plist/>"),
    "__MACOSX/The Book.epub/META-INF/._container.xml": strToU8("junk"),
  };
  for (const [k, v] of Object.entries(files)) folder[`The Book.epub/${k}`] = strToU8(v);
  const zipped = zipSync(folder);

  it("is unwrapped into an EPUB with mimetype first, and opens", () => {
    expect(() => openEpub(zipped)).toThrow(/container/);
    const fixed = unwrapEpub(zipped);
    const names = Object.keys(unzipSync(fixed));
    expect(names[0]).toBe("mimetype");
    expect(names).toContain("META-INF/container.xml");
    expect(names.some((n) => n.startsWith("__MACOSX") || n.startsWith("The Book.epub"))).toBe(false);
    expect(openEpub(fixed).meta.title).toBe("Meditations & Notes");
  });

  it("leaves a real EPUB and what isn't one as they are", () => {
    const real = epub(files);
    expect(unwrapEpub(real)).toBe(real);
    const junk = new Uint8Array([1, 2, 3]);
    expect(unwrapEpub(junk)).toBe(junk);
  });

  it("is known by its name", () => {
    expect(isEpubName("The Three-Body Problem.epub.zip")).toBe(true);
    expect(isEpubName("x.EPUB")).toBe(true);
    expect(isEpubName("x.zip")).toBe(false);
    expect(isEpubName("x", "application/epub+zip")).toBe(true);
    expect(epubBaseName("The Three-Body Problem.epub.zip")).toBe("The Three-Body Problem");
  });
});

describe("searching inside a book", () => {
  it("folds case, accents, Hebrew points and white space, and maps back", () => {
    const { s, map } = foldForSearch("  Café\n  au  LAIT");
    expect(s).toBe("cafe au lait");
    expect(map[0]).toBe(2);
    expect(findInText("שָׁלוֹם עולם", "שלום")).toEqual([{ start: 0, end: 7 }]);
  });

  it("finds every match as ranges of the original text", () => {
    const t = "The walls.  The   WALLS again; the walls!";
    const hits = findInText(t, "the walls");
    expect(hits.length).toBe(3);
    expect(t.slice(hits[1].start, hits[1].end)).toBe("The   WALLS");
    expect(findInText(t, "walls", 2).length).toBe(2);
    expect(findInText(t, "  ")).toEqual([]);
  });

  it("cuts the words around a hit at a word", () => {
    const t = "Nobody remembers who built the walls. They follow no property line that the land registry knows of.";
    const [h] = findInText(t, "walls");
    const e = excerptOf(t, h, 20, 20);
    expect(e.hit).toBe("walls");
    expect(e.pre).toBe("…who built the ");
    expect(e.post).toBe(". They follow no…");
  });

  it("reads a chapter's text as the reader shows it", () => {
    const book = openEpub(epub({ "OEBPS/content.opf": OPF3, "OEBPS/nav.xhtml": NAV, "OEBPS/Text/ch 1.xhtml": CH1, "OEBPS/Text/ch2.xhtml": "<html><body><p>A note.</p></body></html>" }));
    const { text: t, heading } = chapterText(book, 0);
    expect(heading).toBe("First & best");
    expect(t).toContain("First & best");
    expect(t).not.toContain("alert");
  });
});

describe("footnotes in a pop-up", () => {
  const NOTES = `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body>
    <aside epub:type="footnote" id="fn1"><p>The walls are <i>older</i> than the village.</p></aside>
    <p id="n2"><a href="ch2.xhtml#r2">2</a>. Some say a monastery.</p>
    <ol><li id="n3">Or no one at all.</li></ol>
    <dl><dt id="t1">Cairn</dt><dd>A heap of stones.</dd></dl>
    <h2 id="later">Later</h2><p>${"Long text. ".repeat(300)}</p>
  </body></html>`;
  const book = openEpub(epub({ "OEBPS/content.opf": OPF3.replace('<spine>', '<spine>').replace('href="Text/ch2.xhtml"', 'href="Text/notes.xhtml"'), "OEBPS/nav.xhtml": NAV, "OEBPS/Text/ch 1.xhtml": CH1, "OEBPS/Text/notes.xhtml": NOTES }));
  const at = (frag: string) => `OEBPS/Text/notes.xhtml#${frag}`;

  it("opens a noteref's note, an epub:type note, and a numbered mark's paragraph", () => {
    expect(footnoteOf(book, at("fn1"), { etype: "noteref", text: "1", sup: true })?.html).toBe("<p>The walls are <i>older</i> than the village.</p>");
    expect(footnoteOf(book, at("fn1"), { text: "see here", sup: false })?.text).toBe("The walls are older than the village."); // the target says it's a note
    expect(footnoteOf(book, at("n2"), { text: "2", sup: false })?.text).toBe("2. Some say a monastery.");
    expect(footnoteOf(book, at("n3"), { text: "[3]", sup: false })?.html).toBe("Or no one at all.");
    expect(footnoteOf(book, at("t1"), { text: "*", sup: true })?.text).toBe("Cairn A heap of stones.");
  });

  it("lets other links go there", () => {
    expect(footnoteOf(book, at("n2"), { text: "the monastery chapter", sup: false })).toBeNull(); // not a mark
    expect(footnoteOf(book, at("later"), { text: "4", sup: true })).toBeNull(); // a heading: the whole section, too long
    expect(footnoteOf(book, "OEBPS/Text/notes.xhtml", { etype: "noteref", text: "1", sup: true })).toBeNull(); // no #id
    expect(footnoteOf(book, at("nothing"), { etype: "noteref", text: "1", sup: true })).toBeNull();
  });

  it("knows a footnote's mark", () => {
    for (const m of ["1", "[12]", "(3)", "*", "††", "iv", "a"]) expect(isNoteMark(m)).toBe(true);
    for (const m of ["Chapter 1", "12345", "see"]) expect(isNoteMark(m)).toBe(false);
  });
});

describe("which book page an EPUB is", () => {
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
});
