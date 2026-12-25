/* Markdown → HTML for reading views, Obsidian flavoured: [[wikilinks]] (to #doc/… or a "create it" link),
   #tags, task checkboxes that can be ticked, single line breaks kept, every block dir="auto" so Hebrew
   and English paragraphs each read the right way. Raw HTML in notes is not rendered (html: false). */
import { imageOpts, isImageName } from "../../shared/images.ts";
import { textDir } from "./dir";
import MarkdownIt from "markdown-it";
import footnote from "markdown-it-footnote";
import type { StateCore, StateInline, Token } from "markdown-it";
import { parseSketch, sketchMarkup } from "../../shared/sketch.ts";
import { isAttachmentPath } from "../../shared/attachments.ts";
import { parseLinkInner } from "../../shared/vault.ts";
import { docHref, tagHref } from "./route";

export interface MdEnv {
  resolve: (target: string) => string | undefined;
  /** What a link to this file says when it has no alias: a locked note's title (its file name is neutral). */
  title?: (path: string) => string | undefined;
  /** An embedded drawing: its path and SVG text, if the vault has it. */
  sketch?: (target: string) => { path: string; svg: string } | undefined;
  /** An embedded note (![[Note]] or ![[Note#Heading]] on its own line): its path, title and the text to show. */
  embed?: (target: string, heading?: string) => { path: string; title: string; body: string } | undefined;
  /** How deep in embeds this is (embeds stop at 2, and never show the note they're in). */
  depth?: number;
  /** The note being shown, so it never embeds itself. */
  self?: string;
  /** A web address's picture and site from the vault's saved link with it, for a preview card. */
  linkInfo?: (url: string) => { image?: string; site?: string } | undefined;
  /** Claude's text: pictures from the web are shown as links, never loaded (shared/ask.ts `noImages` says why). */
  answer?: boolean;
}

/** The part of a body under a heading (to the next heading of the same level or higher); undefined if there's none. */
export function sectionOf(body: string, heading: string): string | undefined {
  const lines = body.split("\n");
  const want = heading.trim().toLowerCase();
  const at = lines.findIndex((l) => { const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l); return !!m && m[2].toLowerCase() === want; });
  if (at < 0) return undefined;
  const level = /^#+/.exec(lines[at])![0].length;
  let end = lines.length;
  for (let i = at + 1; i < lines.length; i++) { const m = /^(#{1,6})\s/.exec(lines[i]); if (m && m[1].length <= level) { end = i; break; } }
  return lines.slice(at + 1, end).join("\n").trim();
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: true, typographer: false });

// Footnotes ([^1] … [^1]: text), as Obsidian has them. The plugin's own links (#fn1, #fnref1) would be read
// as app routes, so the reference is a plain superscript and the notes are a numbered list at the end.
md.use(footnote);
md.renderer.rules.footnote_ref = (tokens: Token[], idx: number) => {
  const m = tokens[idx].meta as { id: number; subId: number; label?: string };
  return `<sup class="fn-ref">${esc(m.label ?? String(m.id + 1))}</sup>`;
};
md.renderer.rules.footnote_block_open = () => '<section class="footnotes" dir="auto"><ol class="footnotes-list">\n';
md.renderer.rules.footnote_open = (tokens: Token[], idx: number) => {
  const m = tokens[idx].meta as { id: number; label?: string };
  return `<li class="footnote-item" value="${Number(m.label) || m.id + 1}">`;
};
md.renderer.rules.footnote_anchor = () => "";

// [[target#heading|alias]] and ![[embed]]
md.inline.ruler.before("link", "wikilink", (state: StateInline, silent: boolean) => {
  const start = state.pos;
  const embed = state.src.charCodeAt(start) === 0x21; /* ! */
  const open = embed ? start + 1 : start;
  if (state.src.slice(open, open + 2) !== "[[") return false;
  const end = state.src.indexOf("]]", open + 2);
  if (end < 0) return false;
  const inner = state.src.slice(open + 2, end);
  if (!inner.trim() || inner.includes("\n") || inner.includes("[[")) return false;
  if (!silent) {
    const t = state.push("wikilink", "", 0);
    t.meta = { ...parseLinkInner(inner), embed };
  }
  state.pos = end + 2;
  return true;
});

// #tag (not a heading, not inside a word or URL, not all digits)
const TAG_AT = /^#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/u;
md.inline.ruler.after("wikilink", "hashtag", (state: StateInline, silent: boolean) => {
  if (state.src.charCodeAt(state.pos) !== 0x23) return false;
  const prev = state.pos > 0 ? state.src[state.pos - 1] : " ";
  if (!/[\s(,;]/.test(prev)) return false;
  const m = TAG_AT.exec(state.src.slice(state.pos));
  if (!m) return false;
  if (!silent) {
    const t = state.push("hashtag", "", 0);
    t.meta = { tag: m[1].replace(/\/+$/, "") };
  }
  state.pos += m[0].length;
  return true;
});

// ==highlight== (Obsidian's), as <mark>; its inside is parsed as usual
md.inline.ruler.before("emphasis", "mark", (state: StateInline, silent: boolean) => {
  const start = state.pos;
  if (state.src.charCodeAt(start) !== 0x3d || state.src.charCodeAt(start + 1) !== 0x3d) return false;
  const end = state.src.indexOf("==", start + 2);
  if (end < 0 || end === start + 2) return false;
  const inner = state.src.slice(start + 2, end);
  if (inner.includes("\n") || /^\s|\s$/.test(inner)) return false;
  if (!silent) {
    const max = state.posMax;
    state.push("mark_open", "mark", 1);
    state.pos = start + 2;
    state.posMax = end;
    state.md.inline.tokenize(state);
    state.push("mark_close", "mark", -1);
    state.posMax = max;
  }
  state.pos = end + 2;
  return true;
});

/** Obsidian's callout types and the family each one is coloured as. */
const CALLOUT: Record<string, string> = {
  note: "note", info: "note", todo: "note", abstract: "tip", summary: "tip", tldr: "tip", tip: "tip", hint: "tip", important: "tip",
  success: "ok", check: "ok", done: "ok", question: "question", help: "question", faq: "question",
  warning: "warn", caution: "warn", attention: "warn", failure: "bad", fail: "bad", missing: "bad", danger: "bad", error: "bad", bug: "bad",
  example: "example", quote: "quote", cite: "quote",
};
/** A callout kind's colour family (`callout-<family>` in styles.css); unknown kinds are notes. */
export const calloutFamily = (kind: string) => CALLOUT[kind.toLowerCase()] ?? "note";

const BLOCKS = new Set(["paragraph_open", "heading_open", "blockquote_open", "list_item_open", "table_open"]);

md.core.ruler.push("obsidian", (state: StateCore) => {
  const toks = state.tokens;
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    if (BLOCKS.has(t.type)) {
      t.attrSet("dir", "auto");
    }
    // a list whose first item is Hebrew is rtl, so its bullets or numbers get their room on the right
    if ((t.type === "bullet_list_open" || t.type === "ordered_list_open") && !t.attrGet("dir")) {
      const first = toks.slice(i + 1).find((x) => x.type === "inline");
      if (textDir(first?.content) === "rtl") t.attrSet("dir", "rtl");
    }
    // > [!note] Title  (Obsidian's callout): the quote gets a class, the first line becomes its title
    if (t.type === "blockquote_open" && toks[i + 1]?.type === "paragraph_open" && toks[i + 2]?.type === "inline") {
      const inl = toks[i + 2];
      const first = inl.children?.[0];
      const m = first?.type === "text" ? /^\[!([A-Za-z-]+)\]([+-]?)[ \t]*/.exec(first.content) : null;
      if (first && m && inl.children) {
        const type = m[1].toLowerCase();
        first.content = first.content.slice(m[0].length);
        const br = inl.children.findIndex((c) => c.type === "softbreak" || c.type === "hardbreak");
        const head = br < 0 ? inl.children : inl.children.slice(0, br);
        const rest = br < 0 ? [] : inl.children.slice(br + 1);
        const open = new state.Token("callout_title_open", "", 1);
        open.meta = { type, empty: head.every((c) => c.type === "text" && !c.content.trim()) };
        inl.children = [open, ...head, new state.Token("callout_title_close", "", -1), ...rest];
        t.attrJoin("class", `callout callout-${CALLOUT[type] ?? "note"}`);
        t.attrSet("data-callout", type);
      }
    }
    // An Obsidian block id at the end of a paragraph ("… ^p12") is hidden, as Obsidian does, and kept as data-block.
    if (t.type === "inline" && toks[i - 1]?.type === "paragraph_open" && t.children?.length) {
      const last = t.children[t.children.length - 1];
      const m = last.type === "text" ? /\s\^([A-Za-z0-9-]+)$/.exec(last.content) : null;
      if (m) {
        last.content = last.content.slice(0, m.index);
        toks[i - 1].attrSet("data-block", m[1]);
      }
    }
    // a paragraph that is only ![[Note]] is an embedded note: no <p> around it (the embed is a block)
    if (t.type === "inline" && toks[i - 1]?.type === "paragraph_open" && t.children?.length) {
      const real = t.children.filter((c) => !(c.type === "text" && !c.content.trim()));
      const w = real.length === 1 && real[0].type === "wikilink" ? real[0] : null;
      const meta = w?.meta as { target: string; embed: boolean; block?: boolean } | undefined;
      if (w && meta?.embed && !/\.[a-z0-9]{2,4}$/i.test(meta.target.replace(/\.md$/i, ""))) {
        meta.block = true;
        toks[i - 1].hidden = true;
        if (toks[i + 1]?.type === "paragraph_close") toks[i + 1].hidden = true;
        t.children = [w];
      }
    }
    // - [ ] task / - [x] done
    if (t.type === "inline" && toks[i - 1]?.type === "paragraph_open" && toks[i - 2]?.type === "list_item_open") {
      const first = t.children?.[0];
      const m = first?.type === "text" ? /^\[([ xX])\]\s+/.exec(first.content) : null;
      if (first && m && t.children) {
        first.content = first.content.slice(m[0].length);
        const box = new state.Token("task_box", "", 0);
        box.meta = { checked: m[1] !== " ", line: toks[i - 2].map?.[0] ?? -1 };
        // the item's own text in a span, so a ticked item's strike-through doesn't reach its sub-items
        t.children = [box, new state.Token("task_text_open", "", 1), ...t.children, new state.Token("task_text_close", "", -1)];
        toks[i - 2].attrJoin("class", "task");
        if (m[1] !== " ") toks[i - 2].attrJoin("class", "done");
      }
    }
  }
});

const esc = (s: string) => md.utils.escapeHtml(s);

md.renderer.rules.wikilink = (tokens: Token[], idx: number, _o, envAny) => {
  const env = envAny as MdEnv | undefined;
  const { target, heading, alias, embed } = tokens[idx].meta as { target: string; heading?: string; alias?: string; embed: boolean };
  let label = alias ?? (heading ? `${target} › ${heading}` : target);
  if (embed && /\.svg$/i.test(target)) {
    const f = env?.sketch?.(target);
    const s = f && parseSketch(f.svg);
    if (f && s) return `<button type="button" class="sketch-embed" data-sketch="${esc(f.path)}" aria-label="Sketch: tap to draw on it">${sketchMarkup(s)}</button>`;
    // an SVG from elsewhere: shown as an image (an <img> never runs anything inside it)
    if (f) return `<img class="sketch-img" alt="${esc(alias ?? target)}" src="data:image/svg+xml;charset=utf-8,${esc(encodeURIComponent(f.svg))}">`;
  }
  // a locked file (shared/attachments.ts): a place the reading view fills in once it's decrypted (components/Attachments.tsx)
  // a picture (shared/images.ts): a place the reading view fills in (components/Images.tsx); its alt text and width
  // after bars, `![[x.jpg|A sunset|480]]`, which a locked one keeps
  if (embed && (isAttachmentPath(target) || isImageName(target))) {
    const o = imageOpts(alias);
    return `<span class="${isAttachmentPath(target) ? "file-embed" : "img-place"} no-listen" data-${isAttachmentPath(target) ? "file" : "image"}="${esc(target)}"${o.alt ? ` data-alt="${esc(o.alt)}"` : ""}${o.width ? ` data-width="${o.width}"` : ""}></span>`;
  }
  if (embed && !/\.md$/i.test(target) && /\.[a-z0-9]{2,4}$/i.test(target)) return `<span class="embed-chip">📎 ${esc(target)}</span>`;
  const path = env?.resolve?.(target);
  if (embed && (tokens[idx].meta as { block?: boolean }).block && path && env?.embed && (env.depth ?? 0) < 2 && path !== env.self) {
    const e = env.embed(target, heading);
    if (e) {
      const inner = renderMarkdown(e.body, { ...env, depth: (env.depth ?? 0) + 1 })
        .replace(/class="task-box"/g, 'class="task-box" disabled'); // its tasks belong to the other note: ticked there
      const name = heading ? `${e.title} › ${heading}` : e.title;
      return `<div class="note-embed"><a class="embed-title wikilink" href="${esc(docHref(e.path))}">${esc(name)}</a><div class="embed-body">${inner || '<p class="muted small">Empty</p>'}</div></div>`;
    }
  }
  const shown = path && !alias ? env?.title?.(path) : undefined;
  if (shown) label = heading ? `${shown} › ${heading}` : shown;
  if (path) return `<a class="wikilink" href="${esc(docHref(path))}">${esc(label)}</a>`;
  return `<a class="wikilink missing" href="#" data-create="${esc(target)}" title="Not written yet: tap to create">${esc(label)}</a>`;
};
md.renderer.rules.hashtag = (tokens: Token[], idx: number) => {
  const tag = (tokens[idx].meta as { tag: string }).tag;
  return `<a class="hashtag" href="${esc(tagHref(tag.toLowerCase()))}">#${esc(tag)}</a>`;
};
md.renderer.rules.task_box = (tokens: Token[], idx: number) => {
  const { checked, line } = tokens[idx].meta as { checked: boolean; line: number };
  return `<input type="checkbox" class="task-box" data-line="${line}"${checked ? " checked" : ""} aria-label="Done"> `;
};
md.renderer.rules.callout_title_open = (tokens: Token[], idx: number) => {
  const { type, empty } = tokens[idx].meta as { type: string; empty: boolean };
  return `<span class="callout-title"><span class="callout-icon" aria-hidden="true"></span>${empty ? esc(type[0].toUpperCase() + type.slice(1)) : ""}`;
};
md.renderer.rules.callout_title_close = () => `</span>`;
md.renderer.rules.task_text_open = () => `<span class="task-text">`;
md.renderer.rules.task_text_close = () => `</span>`;
const defaultLink = md.renderer.rules.link_open ?? ((t, i, o, _e, self) => self.renderToken(t, i, o));
md.renderer.rules.link_open = (tokens, idx, opts, env, self) => {
  const href = String(tokens[idx].attrGet("href") ?? "");
  if (/^https?:/i.test(href)) { tokens[idx].attrSet("target", "_blank"); tokens[idx].attrSet("rel", "noopener"); }
  // a link whose text is only a number is a citation (Ask the vault's answers): a small chip
  const text = tokens[idx + 1], close = tokens[idx + 2];
  if (text?.type === "text" && close?.type === "link_close" && /^\d{1,2}$/.test(text.content)) tokens[idx].attrJoin("class", "cite");
  // `[text](url "preview")`: a card, as the editor draws it (its picture from the vault's saved link with that address)
  if (/^https?:\/\//i.test(href) && /^preview$/i.test(String(tokens[idx].attrGet("title") ?? ""))) {
    const t = tokens[idx];
    t.attrs = (t.attrs ?? []).filter(([k]) => k !== "title");
    t.attrJoin("class", "link-card");
    const info = (env as unknown as MdEnv | undefined)?.linkInfo?.(href);
    let host = href;
    try { host = new URL(href).hostname.replace(/^www\./, ""); } catch { /* keep it */ }
    t.attrSet("data-host", info?.site || host);
    const img = info?.image && /^https:\/\//i.test(info.image) ? `<img src="${esc(info.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : "";
    return defaultLink(tokens, idx, opts, env, self) + img;
  }
  return defaultLink(tokens, idx, opts, env, self);
};

const defaultImage = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, opts, env, self) => {
  if (!(env as unknown as MdEnv | undefined)?.answer) return defaultImage(tokens, idx, opts, env, self);
  const src = String(tokens[idx].attrGet("src") ?? "");
  const alt = self.renderInlineAsText(tokens[idx].children ?? [], opts, env).trim();
  if (!/^https?:\/\//i.test(src)) return esc(alt);
  return `<a href="${esc(src)}" target="_blank" rel="noopener noreferrer">${esc(alt || src)}</a>`;
};

export function renderMarkdown(body: string, env: MdEnv): string {
  // markdown-it keeps a text's footnotes and link definitions in its env: a copy without them each time, so an embedded
  // note never gets its parent's (or adds its own to them)
  return md.render(body, { ...env, footnotes: undefined, references: undefined } as unknown as Record<string, unknown>);
}
