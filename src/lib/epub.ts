/* Reading an EPUB on the device (PLAN.md §45): the zip (fflate, a file taken out only when it's needed),
   `META-INF/container.xml` → the package (.opf): metadata, manifest, spine; the table of contents from EPUB 3's
   `nav.xhtml` or EPUB 2's `toc.ncx`; the cover; DRM. A chapter's XHTML is cleaned by an allowlist into plain HTML
   for the reader: no scripts, styles, forms or anything from outside; the book's own CSS is never used. Images
   come out as `<img data-src="<path in the zip>">` and links inside the book as `<a data-href="<path>#<id>">`,
   for the reader to fill in; an element's id becomes `data-eid` (ids would clash with the app's). Works with the
   browser's DOMParser and linkedom's (tests): names are matched without their namespace prefix. */
import { unzipSync, zipSync, type Zippable } from "fflate";
import { authorName, fragOf, pathOf, resolveHref, rtlLang } from "../../shared/epubs.ts";

export class EpubError extends Error {}

export interface TocItem { label: string; href: string; children: TocItem[] }
export interface SpineItem { href: string; mediaType: string; linear: boolean; size: number }
export interface EpubMeta { title: string; authors: string[]; language?: string; publisher?: string; description?: string; rtl: boolean }

export interface EpubBook {
  meta: EpubMeta;
  spine: SpineItem[];
  toc: TocItem[];
  /** the cover image's path in the zip */
  cover?: string;
  /** media types by path in the zip */
  types: Map<string, string>;
  /** a file's bytes, taken out of the zip on first use */
  bytes: (path: string) => Uint8Array | undefined;
  text: (path: string) => string | undefined;
}

const decoder = new TextDecoder("utf-8");
const local = (el: Element) => (el.localName || el.nodeName).split(":").pop()!.toLowerCase();
const kids = (el: Element | Document, name?: string) => [...(el as Element).children ?? []].filter((c) => !name || local(c) === name);
function all(el: Element | Document, name: string): Element[] {
  const out: Element[] = [];
  const walk = (e: Element) => { for (const c of [...e.children]) { if (local(c) === name) out.push(c); walk(c); } };
  const root = "documentElement" in el ? el.documentElement : el;
  if (root) { if (local(root) === name) out.push(root); walk(root); }
  return out;
}
const first = (el: Element | Document, name: string) => all(el, name)[0];
const textOf = (el: Element | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
/** An attribute by its name without a prefix (`epub:type`, `xlink:href`, `opf:role`). */
function attr(el: Element, name: string): string | null {
  const direct = el.getAttribute(name);
  if (direct != null) return direct;
  for (const a of [...el.attributes]) if (a.name.split(":").pop() === name) return a.value;
  return null;
}

function parseXml(text: string, type: DOMParserSupportedType = "application/xml"): Document {
  const doc = new DOMParser().parseFromString(text, type);
  if (!doc.documentElement || local(doc.documentElement) === "parsererror" || doc.getElementsByTagName("parsererror").length) {
    if (type !== "text/html") return new DOMParser().parseFromString(text, "text/html"); // sloppy XHTML: read it as HTML
    throw new EpubError("A file in the EPUB couldn't be read.");
  }
  return doc;
}

/** Fonts obfuscated this way are allowed; anything else in encryption.xml is DRM. */
const FONT_OBFUSCATION = new Set(["http://www.idpf.org/2008/embedding", "http://ns.adobe.com/pdf/enc#RC"]);

/** An EPUB as it should be, from a zip of an EPUB's folder (`The Book.epub/mimetype`, `…/META-INF/container.xml`, …,
    with macOS's `__MACOSX/` beside it or not): the folder's files at the top again, `mimetype` first and not
    compressed. Anything else (a real EPUB, or not an EPUB at all) comes back as it was, for `openEpub` to read or
    refuse. */
export function unwrapEpub(data: Uint8Array): Uint8Array {
  const names: string[] = [];
  try {
    unzipSync(data, { filter: (f) => { names.push(f.name); return false; } });
  } catch {
    return data;
  }
  if (names.includes("META-INF/container.xml")) return data;
  const tops = names.filter((n) => !n.startsWith("__MACOSX/") && /^[^/]+\/META-INF\/container\.xml$/.test(n));
  if (tops.length !== 1) return data;
  const pre = tops[0].slice(0, tops[0].indexOf("/") + 1);
  const files = unzipSync(data, { filter: (f) => f.name.startsWith(pre) && !f.name.endsWith("/") });
  const out: Zippable = { mimetype: [new TextEncoder().encode("application/epub+zip"), { level: 0 }] };
  for (const [n, b] of Object.entries(files)) {
    const name = n.slice(pre.length);
    if (name && name !== "mimetype") out[name] = b;
  }
  return zipSync(out, { level: 6 });
}

export function openEpub(data: Uint8Array): EpubBook {
  const sizes = new Map<string, number>();
  try {
    unzipSync(data, { filter: (f) => { sizes.set(f.name, f.originalSize); return false; } });
  } catch {
    throw new EpubError("This isn't an EPUB (it isn't a zip file).");
  }
  const cache = new Map<string, Uint8Array>();
  const bytes = (path: string): Uint8Array | undefined => {
    if (cache.has(path)) return cache.get(path);
    if (!sizes.has(path)) return undefined;
    const got = unzipSync(data, { filter: (f) => f.name === path })[path];
    if (got) cache.set(path, got);
    return got;
  };
  const text = (path: string) => { const b = bytes(path); return b ? decoder.decode(b) : undefined; };

  const container = text("META-INF/container.xml");
  if (!container) throw new EpubError("This isn't an EPUB (it has no META-INF/container.xml).");
  const rootfile = all(parseXml(container), "rootfile").find((r) => (r.getAttribute("media-type") ?? "application/oebps-package+xml") === "application/oebps-package+xml");
  const opfPath = rootfile?.getAttribute("full-path");
  const opfText = opfPath ? text(opfPath) : undefined;
  if (!opfPath || !opfText) throw new EpubError("The EPUB's package file is missing.");

  // DRM: encrypted content (fonts obfuscated for embedding aside), or Adobe's rights file
  const enc = text("META-INF/encryption.xml");
  const drm = sizes.has("META-INF/rights.xml") || (!!enc && all(parseXml(enc), "encryptionmethod").some((m) => !FONT_OBFUSCATION.has(m.getAttribute("Algorithm") ?? "")));
  if (drm) throw new EpubError("This EPUB is protected by DRM (bought from a store such as Kindle, Apple Books or Kobo), so it can't be read here. DRM-free EPUBs open.");

  const opf = parseXml(opfText);
  const md = first(opf, "metadata");
  const dc = (name: string) => (md ? kids(md, name) : []).map((e) => textOf(e)).filter(Boolean);
  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const it of all(opf, "item")) {
    const id = it.getAttribute("id"), href = it.getAttribute("href");
    if (id && href) manifest.set(id, { href: resolveHref(opfPath, href), type: it.getAttribute("media-type") ?? "", props: it.getAttribute("properties") ?? "" });
  }
  const types = new Map([...manifest.values()].map((m) => [pathOf(m.href), m.type]));

  const spineEl = first(opf, "spine");
  const spine: SpineItem[] = [];
  for (const ref of spineEl ? kids(spineEl, "itemref") : []) {
    const m = manifest.get(ref.getAttribute("idref") ?? "");
    if (!m || !/html|xml/i.test(m.type)) continue;
    spine.push({ href: m.href, mediaType: m.type, linear: ref.getAttribute("linear") !== "no", size: sizes.get(m.href) ?? 0 });
  }
  if (!spine.length) throw new EpubError("The EPUB has no chapters.");

  const language = dc("language")[0];
  const authors = (md ? kids(md, "creator") : [])
    .filter((c) => { const role = attr(c, "role"); return !role || role === "aut"; })
    .map((c) => authorName(textOf(c))).filter(Boolean);
  const meta: EpubMeta = {
    title: dc("title")[0] || opfPath.split("/").pop()!.replace(/\.opf$/i, ""),
    authors,
    language,
    publisher: dc("publisher")[0],
    description: dc("description")[0] ? plainText(dc("description")[0]) : undefined,
    rtl: spineEl?.getAttribute("page-progression-direction") === "rtl" || rtlLang(language),
  };

  // the cover: EPUB 3's cover-image, else EPUB 2's <meta name="cover">, else an image named cover
  let cover = [...manifest.values()].find((m) => /\bcover-image\b/.test(m.props))?.href;
  if (!cover) {
    const id = all(opf, "meta").find((m) => m.getAttribute("name") === "cover")?.getAttribute("content");
    const m = id ? manifest.get(id) : undefined;
    if (m && m.type.startsWith("image/")) cover = m.href;
  }
  cover ??= [...manifest.entries()].find(([id, m]) => m.type.startsWith("image/") && /cover/i.test(id + m.href))?.[1].href;

  // the contents: nav.xhtml, else toc.ncx
  let toc: TocItem[] = [];
  const nav = [...manifest.values()].find((m) => /\bnav\b/.test(m.props));
  const navText = nav ? text(pathOf(nav.href)) : undefined;
  if (nav && navText) toc = navToc(parseXml(navText, "application/xhtml+xml"), pathOf(nav.href));
  if (!toc.length) {
    const ncxId = spineEl?.getAttribute("toc");
    const ncx = (ncxId ? manifest.get(ncxId) : undefined) ?? [...manifest.values()].find((m) => m.type === "application/x-dtbncx+xml");
    const ncxText = ncx ? text(pathOf(ncx.href)) : undefined;
    if (ncx && ncxText) toc = ncxToc(parseXml(ncxText), pathOf(ncx.href));
  }

  return { meta, spine, toc, cover, types, bytes, text };
}

function navToc(doc: Document, from: string): TocItem[] {
  const navs = all(doc, "nav");
  const tocNav = navs.find((n) => (attr(n, "type") ?? "").split(/\s+/).includes("toc")) ?? navs[0];
  const ol = tocNav ? first(tocNav, "ol") : undefined;
  const read = (list: Element): TocItem[] => kids(list, "li").map((li) => {
    const a = kids(li, "a")[0] ?? kids(li, "span")[0];
    const sub = kids(li, "ol")[0];
    const href = a?.getAttribute("href");
    return { label: textOf(a), href: href ? resolveHref(from, href) : "", children: sub ? read(sub) : [] };
  }).filter((t) => t.label);
  return ol ? read(ol) : [];
}

function ncxToc(doc: Document, from: string): TocItem[] {
  const map = first(doc, "navmap");
  const read = (el: Element): TocItem[] => kids(el, "navpoint").map((p) => {
    const label = textOf(first(kids(p, "navlabel")[0] ?? p, "text"));
    const src = kids(p, "content")[0]?.getAttribute("src");
    return { label, href: src ? resolveHref(from, src) : "", children: read(p) };
  }).filter((t) => t.label);
  return map ? read(map) : [];
}

/** The book's contents flattened, in order, with each item's depth. */
export function flatToc(toc: TocItem[], depth = 0): (TocItem & { depth: number })[] {
  return toc.flatMap((t) => [{ ...t, depth }, ...flatToc(t.children, depth + 1)]);
}

/** A description's HTML (some books put markup in it) as plain text. */
function plainText(s: string): string {
  if (!/[<&]/.test(s)) return s;
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${s}</body></html>`, "text/html");
  return (doc.documentElement?.textContent || s.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
}

// ── a chapter ────────────────────────────────────────────────────────────────

/** Elements kept as they are (attributes by the rules below). Anything else not in DROP is unwrapped. */
const KEEP = new Set([
  "p", "div", "span", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "ul", "ol", "li", "dl", "dt", "dd",
  "table", "thead", "tbody", "tfoot", "tr", "th", "td", "caption", "em", "i", "strong", "b", "u", "s", "del", "ins",
  "sub", "sup", "small", "br", "hr", "a", "img", "figure", "figcaption", "pre", "code", "section", "article", "aside",
  "header", "footer", "ruby", "rt", "rp", "cite", "q", "abbr", "dfn", "var", "kbd", "samp", "time", "bdi", "bdo", "wbr",
]);
/** Elements dropped with everything in them. */
const DROP = new Set([
  "script", "style", "link", "meta", "title", "head", "iframe", "object", "embed", "form", "input", "button", "select",
  "textarea", "audio", "video", "canvas", "template", "noscript", "math", "map", "area", "source", "track",
]);
const VOID = new Set(["br", "hr", "img", "wbr"]);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = (s: string) => esc(s).replace(/"/g, "&quot;");

export interface Chapter {
  /** cleaned HTML for the reader */
  html: string;
  /** its first heading, if any */
  heading?: string;
  /** the image paths (in the zip) it shows */
  images: string[];
}

/** One chapter (a path in the zip) as cleaned HTML. */
export function readChapter(book: EpubBook, path: string): Chapter {
  const raw = book.text(pathOf(path));
  if (raw == null) return { html: "", images: [] };
  const type = /html/i.test(book.types.get(pathOf(path)) ?? "") && !/xhtml/i.test(book.types.get(pathOf(path)) ?? "") ? "text/html" : "application/xhtml+xml";
  const doc = parseXml(raw, type);
  const body = first(doc, "body") ?? doc.documentElement;
  const images: string[] = [];
  let heading: string | undefined;
  const out: string[] = [];

  const walk = (n: Node) => {
    if (n.nodeType === 3) { out.push(esc(n.nodeValue ?? "")); return; }
    if (n.nodeType !== 1) return;
    const el = n as Element;
    const name = local(el);
    if (DROP.has(name)) return;
    // an SVG cover page: its <image> as a plain picture
    if (name === "svg") {
      const im = first(el, "image");
      const href = im ? attr(im, "href") : null;
      if (href) { const src = resolveHref(path, href); images.push(pathOf(src)); out.push(`<img data-src="${escAttr(pathOf(src))}" alt="">`); }
      return;
    }
    if (!KEEP.has(name)) { el.childNodes.forEach(walk); return; }
    if (!heading && /^h[1-3]$/.test(name)) heading = textOf(el) || undefined;
    const attrs: string[] = [];
    const id = el.getAttribute("id");
    if (id) attrs.push(`data-eid="${escAttr(id)}"`);
    for (const a of ["dir", "lang", "colspan", "rowspan", "title"]) { const v = a === "lang" ? attr(el, "lang") : el.getAttribute(a); if (v) attrs.push(`${a}="${escAttr(v)}"`); }
    const etype = attr(el, "type");
    if (etype && name !== "ol" && name !== "ul") attrs.push(`data-etype="${escAttr(etype)}"`);
    if (name === "ol" && el.getAttribute("start")) attrs.push(`start="${escAttr(el.getAttribute("start")!)}"`);
    if (name === "img") {
      const src = el.getAttribute("src");
      if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src)) return; // nothing from outside the book
      const p = pathOf(resolveHref(path, src));
      images.push(p);
      attrs.push(`data-src="${escAttr(p)}"`, `alt="${escAttr(el.getAttribute("alt") ?? "")}"`);
    }
    if (name === "a") {
      const href = el.getAttribute("href");
      if (href) {
        const to = resolveHref(path, href);
        if (/^https?:/i.test(to)) attrs.push(`href="${escAttr(to)}"`, `target="_blank"`, `rel="noopener noreferrer"`);
        else if (!/^[a-z][a-z0-9+.-]*:/i.test(to)) attrs.push(`data-href="${escAttr(to)}"`, `href="#"`);
      }
    }
    out.push(`<${name}${attrs.length ? " " + attrs.join(" ") : ""}>`);
    if (VOID.has(name)) return;
    el.childNodes.forEach(walk);
    out.push(`</${name}>`);
  };
  body?.childNodes.forEach(walk);
  return { html: out.join("").trim(), heading, images };
}

/** The title to show for a chapter: the contents' entry for it, else its first heading, else "Chapter n". */
export function chapterTitle(book: EpubBook, index: number, heading?: string): string {
  const href = book.spine[index]?.href;
  const hit = href ? flatToc(book.toc).find((t) => pathOf(t.href) === href) : undefined;
  return hit?.label || heading || `Chapter ${index + 1}`;
}

/** Which spine item a path in the zip (with or without #id) is, or -1. */
export const spineIndexOf = (book: EpubBook, href: string) => book.spine.findIndex((s) => s.href === pathOf(href));

// ── searching and footnotes (PLAN.md §46) ──────────────────────────────────

const htmlBody = (html: string) => new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html").body;

/** A chapter's text as the reader shows it: the text of its cleaned HTML, so an index in it is the reader's
    character offset (the place, a search hit); and its first heading, for its title. */
export function chapterText(book: EpubBook, index: number): { text: string; heading?: string } {
  const href = book.spine[index]?.href;
  if (!href) return { text: "" };
  const c = readChapter(book, href);
  return { text: htmlBody(c.html)?.textContent ?? "", heading: c.heading };
}

/** epub:type values that mark a note, or the list of notes it's in. */
const NOTE_TYPES = /\b(foot|end|rear)?notes?\b/;
/** Where a note's text is, climbing from the element a link points to. */
const NOTE_BLOCKS = new Set(["aside", "li", "p", "div", "dd", "section", "blockquote", "td", "dt"]);
/** A note longer than this isn't one: the link goes there instead. */
const NOTE_MAX = 2500;

export interface LinkInfo {
  /** the link's epub:type (`data-etype`), e.g. noteref */
  etype?: string;
  /** its text */
  text: string;
  /** whether it is (or is in) a superscript */
  sup: boolean;
}

/** Whether a link looks like a footnote's mark by itself: 1, [2], *, †, iv. */
export const isNoteMark = (text: string) => /^[[(]?(\d{1,4}|[*†‡§¶#]{1,3}|[ivxlc]{1,6}|[a-z])[\])]?$/i.test(text.trim());

/** The note a link inside the book points to, as cleaned HTML for a pop-up, or null when the link should simply go
    there: an EPUB 3 noteref, or a link to a note (epub:type footnote / endnote / note), or a footnote mark (a number
    or a sign, or in a superscript) pointing at a short paragraph or list item. */
export function footnoteOf(book: EpubBook, href: string, link: LinkInfo): { html: string; text: string } | null {
  const frag = fragOf(href);
  if (!frag) return null;
  const html = readChapter(book, href).html;
  if (!html) return null;
  const body = htmlBody(html);
  const target = body?.querySelector(`[data-eid="${frag.replace(/["\\]/g, "\\$&")}"]`);
  if (!target) return null;
  const typed = (el: Element | null) => { for (let e = el, k = 0; e && e !== body && k < 4; e = e.parentElement, k++) if (NOTE_TYPES.test(e.getAttribute("data-etype") ?? "")) return true; return false; };
  const mark = link.text.trim();
  const isNote = /\bnoteref\b/.test(link.etype ?? "") || typed(target) || ((link.sup || isNoteMark(mark)) && mark.length <= 6);
  if (!isNote) return null;
  // the note: the element pointed to when it's a block, else the block it's in
  let block: Element | null = target;
  while (block && block !== body && !NOTE_BLOCKS.has(block.localName)) block = block.parentElement;
  if (!block || block === body) return null;
  let out = block.localName === "p" || block.localName === "blockquote" ? block.outerHTML : block.innerHTML;
  let text = block.textContent ?? "";
  if (block.localName === "dt") {
    const dd = block.nextElementSibling;
    if (dd?.localName === "dd") { out = `<p><b>${block.innerHTML}</b></p>${dd.innerHTML}`; text += " " + (dd.textContent ?? ""); }
  }
  text = text.replace(/\s+/g, " ").trim();
  if (!text || text.length > NOTE_MAX) return null;
  return { html: out, text };
}
