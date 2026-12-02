/* Sketches: the SVG format, embeds in notes, syncing them, and merging two devices' strokes. */
import { describe, expect, it } from "vitest";
import {
  appendEmbed, HIGHLIGHT, INK, isSketchPath, mergeSketch, outlineToPath, parseSketch, removeEmbed, serializeSketch, sketchEmbeds,
  boxPath, decodePts, encodePts, moveStroke, scaleStroke, sketchMarkup, sketchName, strokeBottom, toPaper, trimmedHeight, type Stroke,
} from "../shared/sketch.ts";
import { isSynced } from "../shared/vault.ts";
import { conflictPath } from "../src/lib/vaultsync.ts";

const a: Stroke = { d: "M10,10 Q20,20 30,30 T40,40 50,50 Z", fill: INK };
const b: Stroke = { d: "M100,200 Q110,210 120,220 T130,230 Z", fill: "#2A78D6" };
const hl: Stroke = { d: "M0,0 L10,0 L10,10 Z", fill: HIGHLIGHT, opacity: 0.35 };
const svg = (strokes: Stroke[], height = 400) => serializeSketch({ width: 1000, height, strokes });

describe("sketch files", () => {
  it("round-trips, one stroke per line, highlighter under the ink", () => {
    const text = svg([a, hl, b]);
    const lines = text.trim().split("\n");
    expect(lines[0]).toContain('data-sketch="knowledge-path"');
    expect(lines[0]).toContain('viewBox="0 0 1000 400"');
    expect(lines.slice(1, -1)).toHaveLength(3);
    expect(lines[1]).toContain(`fill="${HIGHLIGHT}"`);
    const back = parseSketch(text)!;
    expect(back).toMatchObject({ width: 1000, height: 400 });
    expect(back.strokes).toEqual([hl, a, b]);
  });

  it("only edits its own sketches, and lets nothing unsafe through", () => {
    expect(parseSketch('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0,0 L1,1"/></svg>')).toBeNull();
    const evil = svg([a]).replace("</svg>", '<path fill="#000" d="M0,0 L1,1" onload="alert(1)"/>\n<path fill="url(javascript:x)" d="M0,0 L1,1"/>\n<script>alert(1)</script>\n</svg>');
    const s = parseSketch(evil)!;
    expect(s.strokes).toHaveLength(2); // a, and the harmless path (its attributes are rebuilt)
    const html = sketchMarkup(s);
    expect(html).not.toMatch(/script|onload|javascript/);
    expect(html).toContain('fill="currentColor"'); // the default ink follows the theme
  });

  it("names, paths and sync", () => {
    expect(sketchName(new Date(2026, 10, 23, 14, 5, 9))).toBe("Sketch 2026-11-23 14.05.09.svg");
    expect(isSketchPath("Sketches/Sketch 1.svg")).toBe(true);
    expect(isSynced("Sketches/Sketch 1.svg")).toBe(true);
    expect(isSynced("Attachments/photo.png")).toBe(false);
    expect(isSynced(".hub/x.svg")).toBe(false);
    expect(conflictPath("Sketches/Sketch 1.svg", () => false, "2026-11-23")).toBe("Sketches/Sketch 1 (conflict 2026-11-23).svg");
    expect(conflictPath("Notes/A.md", () => false, "2026-11-23")).toBe("Notes/A (conflict 2026-11-23).md");
  });

  it("outline to path data, and the height trimmed to the drawing", () => {
    const d = outlineToPath([[0, 0], [10, 5], [20, 10], [30, 15.04], [40, 20]]);
    expect(d).toBe("M0,0 Q10,5 15,7.5 Q20,10 25,12.5 Q30,15 35,17.5 Z"); // every curve names its control point (no T)
    expect(outlineToPath([[1, 1]])).toBe("");
    expect(strokeBottom(b.d)).toBe(230);
    expect(trimmedHeight([a, b])).toBe(270);
    expect(trimmedHeight([a])).toBe(240); // never less than a small strip
  });
});

describe("embeds in notes", () => {
  it("finds, adds and removes ![[… .svg]]", () => {
    const body = "Intro\n\n![[Sketch 1.svg]]\n\nMore ![[Other.svg|300]] and [[Note]]\n";
    expect(sketchEmbeds(body)).toEqual(["Sketch 1.svg", "Other.svg"]);
    expect(removeEmbed(body, "Sketch 1.svg")).toBe("Intro\n\nMore ![[Other.svg|300]] and [[Note]]\n");
    expect(removeEmbed(body, "Other.svg")).toBe("Intro\n\n![[Sketch 1.svg]]\n\nMore  and [[Note]]\n");
    expect(appendEmbed("Text\n\n", "S.svg")).toBe("Text\n\n![[S.svg]]\n");
    expect(appendEmbed("", "S.svg")).toBe("![[S.svg]]\n");
  });
});

describe("two devices drew on the same sketch", () => {
  it("keeps what either drew and drops what either erased", () => {
    const c: Stroke = { d: "M300,300 L310,310 L300,320 Z", fill: INK };
    const base = svg([a, b]);
    const mine = svg([a, b, c], 500); // I drew c
    const theirs = svg([b, hl]);       // they erased a and highlighted
    const merged = parseSketch(mergeSketch(base, mine, theirs)!)!;
    expect(merged.strokes).toEqual([hl, b, c]);
    expect(merged.height).toBe(500);
  });
  it("leaves anything else to the text merge", () => {
    expect(mergeSketch("", "<svg/>", svg([a]))).toBeNull();
  });
});

describe("the lasso", () => {
  const square = [[0, 0], [100, 0], [100, 100], [0, 100]];
  it("catches strokes mostly inside the loop", async () => {
    const { inLasso, inPolygon } = await import("../shared/sketch.ts");
    expect(inPolygon(50, 50, square)).toBe(true);
    expect(inPolygon(150, 50, square)).toBe(false);
    expect(inLasso("M10,10 L20,20 L30,10 Z", square)).toBe(true);
    expect(inLasso("M90,50 L95,50 L110,50 L120,50 L130,50 Z", square)).toBe(false); // 2 of 5 points inside
    expect(inLasso("M10,10 L20,20 Z", [[0, 0], [10, 10]])).toBe(false); // not a loop
  });
  it("moves strokes and boxes them", async () => {
    const { moveStroke, boundsOf } = await import("../shared/sketch.ts");
    const s = { d: "M10,10 Q20,20 30,30 T40,40 50,-5 Z", fill: INK };
    expect(moveStroke(s, 5, -2.5).d).toBe("M15,7.5 Q25,17.5 35,27.5 T45,37.5 55,-7.5 Z");
    expect(moveStroke(s, 0, 0)).toEqual(s);
    expect(boundsOf([s, b])).toEqual({ x: 10, y: -5, w: 120, h: 235 });
    expect(boundsOf([])).toBeNull();
  });
});

describe("paper", () => {
  it("is written on the <svg> and as a pattern, read back, and never read as strokes", () => {
    const text = serializeSketch({ width: 1000, height: 400, strokes: [a], paper: { kind: "grid", gap: 25 } });
    const lines = text.trim().split("\n");
    expect(lines[0]).toContain('data-paper="grid" data-gap="25"');
    expect(lines[1]).toMatch(/^<defs><pattern id="kp-paper"[^]*<\/defs><rect class="sketch-paper"[^]*fill="url\(#kp-paper\)"\/>$/);
    expect(lines[1]).not.toContain("<path");
    const back = parseSketch(text)!;
    expect(back.paper).toEqual({ kind: "grid", gap: 25 });
    expect(back.strokes).toEqual([a]);
    expect(parseSketch(svg([a]))!.paper).toBeUndefined(); // plain, like every sketch before paper
  });
  it("music staff: five lines a staff, a staff every 7 gaps, saved in whole staves", async () => {
    const { paperRow } = await import("../shared/sketch.ts");
    const text = serializeSketch({ width: 1000, height: 400, strokes: [a], paper: { kind: "staff", gap: 10 } });
    expect(text).toContain('data-paper="staff" data-gap="10"');
    expect(text.split("\n")[1].match(/<line /g)).toHaveLength(5);
    expect(text).toContain('height="70"');
    expect(parseSketch(text)!.paper).toEqual({ kind: "staff", gap: 10 });
    expect(paperRow({ kind: "staff", gap: 10 })).toBe(70);
    expect(trimmedHeight([b], 240, 40, 70)).toBe(280);
  });
  it("takes only known kinds and sane gaps", () => {
    expect(toPaper("lined", "34")).toEqual({ kind: "lined", gap: 34 });
    expect(toPaper("dots", "9999")).toEqual({ kind: "dots", gap: 25 });
    expect(toPaper("url(x)", 20)).toBeUndefined();
    expect(toPaper(undefined, 20)).toBeUndefined();
  });
  it("inline markup gives each sketch its own pattern id", () => {
    const s = { width: 1000, height: 300, strokes: [a], paper: { kind: "lined" as const, gap: 34 } };
    const one = sketchMarkup(s), two = sketchMarkup(s);
    const id = (h: string) => /pattern id="([^"]+)"/.exec(h)![1];
    expect(id(one)).not.toBe(id(two));
    expect(one).toContain(`url(#${id(one)})`);
  });
  it("saves whole rows", () => {
    expect(trimmedHeight([b], 240, 40, 34)).toBe(272); // 270 → 8 rows of 34
    expect(trimmedHeight([b], 240, 40, 0)).toBe(270);
  });
  it("a merge keeps the side that changed the paper", () => {
    const base = serializeSketch({ width: 1000, height: 400, strokes: [a] });
    const mine = serializeSketch({ width: 1000, height: 400, strokes: [a], paper: { kind: "lined", gap: 34 } });
    const theirs = serializeSketch({ width: 1000, height: 400, strokes: [a, b] });
    expect(parseSketch(mergeSketch(base, mine, theirs)!)!.paper).toEqual({ kind: "lined", gap: 34 });
    expect(parseSketch(mergeSketch(base, theirs, mine)!)!.paper).toEqual({ kind: "lined", gap: 34 });
    expect(parseSketch(mergeSketch(base, theirs, theirs)!)!.paper).toBeUndefined();
  });
});

describe("the points a stroke was drawn from", () => {
  const pts = [[10.04, 20, 0.5], [12.3, 19.95, 0.62], [15, 18.5, 0.6]];
  const inked: Stroke = { d: "M10,10 Q20,20 30,30 Z", fill: INK, ink: { brush: "fountain", size: 6, sl: 0.3, pts } };
  it("encode as integer changes and come back to a tenth", () => {
    const text = encodePts(pts);
    expect(text).toBe("100,200,50 23,0,12 27,-15,-2");
    expect(decodePts(text)).toEqual([[10, 20, 0.5], [12.3, 20, 0.62], [15, 18.5, 0.6]]);
    expect(decodePts("1,2,3 x")).toBeNull();
    expect(decodePts("")).toBeNull();
  });
  it("round-trip through the file, and a stroke without them reads as before", () => {
    const text = svg([a, inked]);
    expect(text).toContain('data-brush="fountain" data-size="6" data-sl="0.3" data-pts="100,200,50 23,0,12 27,-15,-2"');
    const back = parseSketch(text)!;
    expect(back.strokes[0]).toEqual(a);
    expect(back.strokes[1].ink).toEqual({ brush: "fountain", size: 6, sl: 0.3, pts: [[10, 20, 0.5], [12.3, 20, 0.62], [15, 18.5, 0.6]] });
    const sim = parseSketch(svg([{ ...inked, ink: { ...inked.ink!, sim: true } }]))!;
    expect(sim.strokes[0].ink!.sim).toBe(true);
    const th = svg([{ ...inked, ink: { ...inked.ink!, th: 0 } }]);
    expect(th).toContain('data-th="0"');
    expect(parseSketch(th)!.strokes[0].ink!.th).toBe(0);
    expect(parseSketch(th.replace('data-th="0"', 'data-th="7"'))!.strokes[0].ink!.th).toBeUndefined();
  });
  it("drops ink it can't trust, keeping the stroke", () => {
    const bad = svg([inked]).replace('data-brush="fountain"', 'data-brush="spray"');
    expect(parseSketch(bad)!.strokes[0]).toEqual({ d: inked.d, fill: INK });
    const evil = svg([inked]).replace(/data-pts="[^"]*"/, 'data-pts="1,2,3&quot;onload=x"');
    expect(parseSketch(evil)!.strokes[0].ink).toBeUndefined();
  });
  it("move and scale with the stroke", () => {
    expect(moveStroke(inked, 5, -5).ink!.pts[0]).toEqual([15.04, 15, 0.5]);
    const s = scaleStroke(inked, 10, 10, 2);
    expect(s.d).toBe("M10,10 Q30,30 50,50 Z");
    expect(s.ink!.size).toBe(12);
    expect(s.ink!.pts[1].map((v) => +v.toFixed(6))).toEqual([14.6, 29.9, 0.62]);
    expect(scaleStroke(a, 0, 0, 0.5).d).toBe("M5,5 Q10,10 15,15 T20,20 25,25 Z");
  });
});

describe("pencil strokes", () => {
  const pencil: Stroke = { d: "M10,10 Q20,20 30,30 Z", fill: INK, ink: { brush: "pencil", size: 3.2, sl: 0.3, pts: [[1, 2, 0.5], [3, 4, 0.5]] } };
  it("carry the graphite grain in the file and inline, and read back as pencil", () => {
    const text = serializeSketch({ width: 1000, height: 300, strokes: [a, pencil] });
    expect(text).toContain('<mask id="kp-grain"');
    expect(text).toMatch(/<path fill="#1C1C1E" mask="url\(#kp-grain\)" data-brush="pencil"/);
    expect(serializeSketch({ width: 1000, height: 300, strokes: [a] })).not.toContain("kp-grain");
    const back = parseSketch(text)!;
    expect(back.strokes.map((s) => s.ink?.brush)).toEqual([undefined, "pencil"]);
    expect(back.strokes[1].opacity).toBeUndefined(); // with the ink, not under it like the highlighter
    const html = sketchMarkup(back);
    const id = /<mask id="([^"]+)"/.exec(html)![1];
    expect(html).toContain(`mask="url(#${id})"`);
    expect(html).not.toContain("<path fill=\"#fff\""); // the grain is rects, never strokes
    const soft = serializeSketch({ width: 1000, height: 300, strokes: [{ ...pencil, ink: { ...pencil.ink!, soft: true } }] });
    expect(soft).toContain('<mask id="kp-grain-soft"');
    expect(soft).toContain('mask="url(#kp-grain-soft)"');
    expect(soft).not.toContain('<mask id="kp-grain"');
    expect(parseSketch(soft)!.strokes[0].ink!.soft).toBe(true);
  });
});

describe("text boxes", () => {
  const t: Stroke = { d: boxPath(100, 200, 300, 265), fill: INK, text: { body: "Hello <world> & \"you\"\nsecond line", size: 26 } };
  const heb: Stroke = { d: boxPath(500, 100, 700, 132.5), fill: "#2A78D6", text: { body: "שלום עולם", size: 26, rtl: true } };
  it("round-trip, escaped, one line each, in order with the strokes", () => {
    const text = serializeSketch({ width: 1000, height: 400, strokes: [a, t, heb, b] });
    const lines = text.trim().split("\n");
    expect(lines[2]).toMatch(/^<text fill="#1C1C1E" data-d="M100,200 L300,200 L300,265 L100,265 Z" font-size="26"/);
    expect(lines[2]).toContain("Hello &lt;world&gt; &amp; &quot;you&quot;");
    expect(lines[2].match(/<tspan /g)).toHaveLength(2);
    expect(lines[3]).toContain('direction="rtl"');
    expect(lines[3]).not.toContain("text-anchor");
    expect(lines[3]).toContain('<tspan x="700"');
    expect(parseSketch(text)!.strokes).toEqual([a, t, heb, b]);
  });
  it("inline: the default ink follows the theme; nothing unsafe gets through", () => {
    const html = sketchMarkup({ width: 1000, height: 400, strokes: [t] });
    expect(html).toContain('<text fill="currentColor"');
    expect(html).not.toContain("data-d");
    const evil = serializeSketch({ width: 1000, height: 400, strokes: [t] }).replace("<tspan", '<tspan onclick="x"').replace("Hello", "<script>alert(1)</script>Hello");
    const back = parseSketch(evil)!;
    expect(back.strokes[0].text!.body).not.toContain("<script"); // markup inside a text is dropped; "<world>" was text
    expect(sketchMarkup(back)).not.toMatch(/<script|onclick/);
  });
  it("move, scale and merge like strokes", () => {
    expect(moveStroke(t, 10, 5).d).toBe("M110,205 L310,205 L310,270 L110,270 Z");
    expect(scaleStroke(t, 100, 200, 2).text!.size).toBe(52);
    const base = serializeSketch({ width: 1000, height: 400, strokes: [t] });
    const edited = serializeSketch({ width: 1000, height: 400, strokes: [{ ...t, text: { ...t.text!, body: "Edited" } }] });
    const other = serializeSketch({ width: 1000, height: 400, strokes: [t, b] });
    const merged = parseSketch(mergeSketch(base, edited, other)!)!;
    expect(merged.strokes.map((s) => s.text?.body ?? "stroke").sort()).toEqual(["Edited", "stroke"]);
  });
});

describe("turning a selection", () => {
  it("turns outlines and points about a centre; text boxes stay upright", async () => {
    const { rotateStroke, boxPath, boundsOf } = await import("../shared/sketch.ts");
    const s: Stroke = { d: "M10,0 L20,0 Z", fill: INK, ink: { brush: "ballpoint", size: 4, sl: 0.3, pts: [[10, 0, 0.5]] } };
    const r = rotateStroke(s, 0, 0, 90);
    expect(r.d).toBe("M0,10 L0,20 Z");
    expect(r.ink!.pts[0].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 10, 0.5]);
    const t: Stroke = { d: boxPath(10, -5, 30, 5), fill: INK, text: { body: "hi", size: 10 } };
    const rt = rotateStroke(t, 0, 0, 90);
    expect(boundsOf([rt])).toEqual({ x: -10, y: 15, w: 20, h: 10 }); // centre (20,0) → (0,20), still 20 × 10
    expect(rotateStroke(s, 0, 0, 0).d).toBe(s.d);
  });
});

describe("images", () => {
  const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  it("round-trip under everything, and only safe data URLs", async () => {
    const { boxPath } = await import("../shared/sketch.ts");
    const img: Stroke = { d: boxPath(50, 60, 450, 360), fill: INK, image: { href: png } };
    const text = serializeSketch({ width: 1000, height: 400, strokes: [a, hl, img] });
    const lines = text.trim().split("\n");
    expect(lines[1]).toBe(`<image data-d="M50,60 L450,60 L450,360 L50,360 Z" x="50" y="60" width="400" height="300" preserveAspectRatio="none" href="${png}"/>`);
    expect(parseSketch(text)!.strokes).toEqual([img, hl, a]);
    expect(sketchMarkup(parseSketch(text)!)).toContain(`<image x="50"`);
    const evil = text.replace(png, "javascript:alert(1)");
    expect(parseSketch(evil)!.strokes.some((s) => s.image)).toBe(false);
    expect(parseSketch(text.replace(png, "https://example.com/x.png"))!.strokes.some((s) => s.image)).toBe(false);
  });
});

describe("what the handwriting says", () => {
  it("is kept with the key of the ink it was read from, and found without parsing", async () => {
    const { inkKey, sketchReadingOf } = await import("../shared/sketch.ts");
    const key = inkKey([a, b]);
    expect(key).toMatch(/^[0-9a-f]{8}$/);
    expect(inkKey([a])).not.toBe(key);
    const text = serializeSketch({ width: 1000, height: 400, strokes: [a, b], reading: { text: "x² + 1\nשלום <a>", of: key } });
    expect(text.split("\n")[1]).toBe(`<desc data-reading="${key}">x² + 1&#10;שלום &lt;a&gt;</desc>`);
    expect(parseSketch(text)!.reading).toEqual({ text: "x² + 1\nשלום <a>", of: key });
    expect(sketchReadingOf(text)).toBe("x² + 1\nשלום <a>");
    expect(sketchReadingOf(svg([a]))).toBe("");
    const { sketchWordsOf, boxPath } = await import("../shared/sketch.ts");
    const withBox = serializeSketch({ width: 1000, height: 400, strokes: [{ d: boxPath(0, 0, 50, 20), fill: INK, text: { body: "typed & said", size: 16 } }], reading: { text: "read", of: key } });
    expect(sketchWordsOf(withBox)).toBe("read\ntyped & said");
  });
  it("a merge keeps a reading only if it matches the merged ink", async () => {
    const { inkKey } = await import("../shared/sketch.ts");
    const base = serializeSketch({ width: 1000, height: 400, strokes: [a] });
    const mine = serializeSketch({ width: 1000, height: 400, strokes: [a], reading: { text: "hi", of: inkKey([a]) } });
    expect(parseSketch(mergeSketch(base, mine, base)!)!.reading?.text).toBe("hi");
    const theirs = serializeSketch({ width: 1000, height: 400, strokes: [a, b] });
    expect(parseSketch(mergeSketch(base, mine, theirs)!)!.reading).toBeUndefined(); // they drew more: read again
  });
});
