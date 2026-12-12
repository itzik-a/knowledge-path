/* The checks the UI audit runs in the page, as JavaScript text (they run in Chrome, not in Node). Each returns
   findings: { check, severity: "high" | "medium" | "low", message, where, box }. They report what a rule can see;
   the screenshots are for the rest. */

export interface Finding {
  check: string;
  severity: "high" | "medium" | "low";
  message: string;
  where: string;
  box?: [number, number, number, number];
  /** found with the page scrolled to its end (on that screenshot) */
  end?: boolean;
}

export interface CheckOpts {
  touch: boolean;
  safeTop: number;
  safeBottom: number;
  /** the on-screen keyboard is up (the home indicator's strip is under it) */
  kb?: boolean;
  /** false: skip the contrast check */
  contrast?: boolean;
  /** the bottom-of-list pass: the page scrolled to its end */
  bottom?: boolean;
}

export const CHECKS_JS = String.raw`
window.__checks = function (o) {
  const out = [];
  const W = innerWidth, H = innerHeight;
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => {
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = cs(e);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0.5 && r.height > 0.5;
  };
  const sel = (el) => {
    const parts = [];
    let e = el;
    for (let i = 0; e && e.nodeType === 1 && i < 4; i++, e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      const cls = [...e.classList].filter((c) => !/^(cm-|ͼ)/.test(c)).slice(0, 2);
      if (cls.length) s += "." + cls.join(".");
      parts.unshift(s);
      if (e.classList.contains("main") || e.tagName === "DIALOG") break;
    }
    return parts.join(" > ");
  };
  const label = (el) => (el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 60);
  const box = (r) => [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)];
  const add = (check, severity, message, el, r) => out.push({ check, severity, message, where: el ? sel(el) : "", box: r ? box(r) : el ? box(el.getBoundingClientRect()) : undefined });
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 0);
  const all = [...document.querySelectorAll("body *")].filter((el) => !el.closest("svg") || el.tagName.toLowerCase() === "svg");
  const modal = [...document.querySelectorAll("dialog[open]")].pop();
  // what's in front: an open modal dialog, else the page
  const inFront = (el) => !modal || modal.contains(el);

  // ── 1. wider than the screen ─────────────────────────────────
  const scrollsX = (e) => { const s = cs(e); return /(auto|scroll|hidden|clip)/.test(s.overflowX) && e !== document.body && e !== document.documentElement; };
  if (document.scrollingElement.scrollWidth > W + 1 && !modal) {
    const wide = all.filter((el) => {
      if (!visible(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.right <= W + 1 || r.left >= W) return false;
      for (let p = el.parentElement; p; p = p.parentElement) if (scrollsX(p)) return false;
      return cs(el).position !== "fixed";
    });
    const top = wide.filter((el) => !wide.includes(el.parentElement)).slice(0, 4);
    for (const el of top) add("overflow", "high", "The page scrolls sideways: this is " + Math.round(el.getBoundingClientRect().right - W) + "px past the screen's right edge", el);
  }
  // inside an open dialog
  if (modal) {
    for (const el of [...modal.querySelectorAll("*")]) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right > W + 1 && r.left < W && ![...ancestors(el)].some(scrollsX) && cs(el).position !== "fixed") {
        if (!el.parentElement || el.parentElement.getBoundingClientRect().right <= W + 1) add("overflow", "high", "Past the screen's right edge in the sheet by " + Math.round(r.right - W) + "px", el);
      }
    }
  }
  function* ancestors(el) { for (let p = el.parentElement; p && p !== modal; p = p.parentElement) yield p; }

  // ── 2. text cut off without an ellipsis ─────────────────────
  for (const el of all) {
    if (!inFront(el) || !ownText(el) || !visible(el)) continue;
    const s = cs(el);
    if (!/(hidden|clip)/.test(s.overflowX) || s.textOverflow === "ellipsis" || el.closest(".cm-editor")) continue;
    if (el.clientWidth <= 2 || el.clientHeight <= 2 || /visually-hidden|sr-only/.test(el.className)) continue; // for VoiceOver only
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) add("clipped", "medium", "Text cut off (" + el.scrollWidth + "px of text in " + el.clientWidth + "px): “" + label(el).slice(0, 40) + "”", el);
  }

  // a field shown as a title (a long value in an ordinary field is expected to scroll)
  for (const el of document.querySelectorAll("input[class*=title]")) {
    if (!inFront(el) || !visible(el) || !el.value || el === document.activeElement) continue;
    if (el.scrollWidth > el.clientWidth + 2) add("clipped", "medium", "A field's text is cut off (" + el.scrollWidth + "px in " + el.clientWidth + "px): “" + el.value.slice(0, 40) + "”", el);
  }

  // ── 3. floating things overlapping each other ────────────────
  const floating = all.filter((el) => {
    const p = cs(el).position;
    if (p !== "fixed" && p !== "sticky") return false;
    if (!visible(el) || !inFront(el)) return false;
    const r = el.getBoundingClientRect();
    return r.width * r.height < W * H * 0.6 && r.bottom > 0 && r.top < H;
  });
  for (let i = 0; i < floating.length; i++) for (let j = i + 1; j < floating.length; j++) {
    const a = floating[i], b = floating[j];
    if (a.contains(b) || b.contains(a)) continue;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    const inside = (x, y) => x.left >= y.left - 1 && x.right <= y.right + 1 && x.top >= y.top - 1 && x.bottom <= y.bottom + 1;
    const small = (x) => x.width <= 72 && x.height <= 72;
    if ((inside(ra, rb) && small(ra)) || (inside(rb, ra) && small(rb))) continue; // a button docked in a bar (the + in the tab bar)
    // a popover (the Aa and ⓘ panels) is meant to lie over what's under it, and a sticky column as tall as the screen
    // (the sidebar, the Notes list beside a note) is a column, not a floating thing
    const popover = (x) => x.matches(".read-panel, .info-panel");
    const column = (x, r) => cs(x).position === "sticky" && r.height >= H * 0.8;
    if (popover(a) || popover(b) || column(a, ra) || column(b, rb)) continue;
    if (w > 6 && h > 6) add("overlap", "high", "Two floating things overlap by " + Math.round(w) + "×" + Math.round(h) + "px: " + sel(a) + " and " + sel(b), a, { left: Math.max(ra.left, rb.left), top: Math.max(ra.top, rb.top), width: w, height: h });
  }

  const pinnedUp = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (["fixed", "sticky"].includes(cs(e).position)) return true; return false; };

  // ── 4. the end of the page under a bottom bar ───────────────
  if (o.bottom && !modal) {
    const se = document.scrollingElement;
    if (se.scrollTop + H >= se.scrollHeight - 2) {
      const bars = floating.filter((el) => { const r = el.getBoundingClientRect(); return r.top > H * 0.5 && r.bottom >= H - 60 && r.width > 120; });
      const barTop = Math.min(...bars.map((b) => b.getBoundingClientRect().top), H);
      const main = document.querySelector(".main");
      if (main) {
        let last = null, lastB = -1;
        for (const el of main.querySelectorAll("*")) {
          if (!visible(el) || pinnedUp(el) || el.closest("[class*=dock]")) continue;
          if (!(ownText(el) || el.matches("button, a, input, img, li"))) continue;
          const r = el.getBoundingClientRect();
          if (r.bottom > lastB) { lastB = r.bottom; last = el; }
        }
        if (last && lastB > barTop + 4) add("hidden-end", "high", "Scrolled to the end, the last thing (“" + label(last).slice(0, 40) + "”) is " + Math.round(lastB - barTop) + "px under a bottom bar", last);
      }
    }
  }

  // ── 5. tap targets under 44px (touch) ───────────────────────
  if (o.touch) {
    const seen = new Map();
    for (const el of all) {
      if (!el.matches("a[href], button, [role=button], input:not([type=hidden]), select, textarea, summary") || el.disabled) continue;
      if (!inFront(el) || !visible(el) || el.closest(".cm-editor, .prose p, .prose li, .prose td, .prose blockquote, .prose h1, .prose h2, .prose h3")) continue;
      if (el.matches("input[type=color]") ) continue;
      const r0 = el.getBoundingClientRect();
      // an invisible ::after laid over it (the app's way to a 44px target that looks smaller) counts
      const hit = (pe) => {
        const a = getComputedStyle(el, pe);
        if (a.content === "none" || a.position !== "absolute") return null;
        const n = (v) => (v.endsWith("px") ? parseFloat(v) : null);
        const h = n(a.height) ?? r0.height - (n(a.top) ?? 0) - (n(a.bottom) ?? 0);
        const w = Math.max(n(a.width) ?? r0.width - (n(a.left) ?? 0) - (n(a.right) ?? 0), n(a.minWidth) ?? 0);
        return { width: Math.max(w, r0.width), height: Math.max(h, r0.height) };
      };
      const ext = hit("::after") || hit("::before");
      const r = { left: r0.left, top: r0.top, width: ext ? ext.width : r0.width, height: ext ? ext.height : r0.height };
      if (r.width >= 44 && r.height >= 44) continue;
      // the parent row is the target (a checkbox inside a 44px label…)
      const host = el.closest("label");
      if (host && host.getBoundingClientRect().height >= 44 && host.getBoundingClientRect().width >= 44) continue;
      const key = sel(el);
      const prev = seen.get(key);
      if (prev) { prev.n++; continue; }
      const f = { check: "tap-target", severity: Math.min(r.width, r.height) < 32 ? "medium" : "low", message: "", where: key, box: box(r), n: 1, size: Math.round(r.width) + "×" + Math.round(r.height), name: label(el) };
      seen.set(key, f);
    }
    for (const f of seen.values()) { f.message = "Smaller than 44px to tap: " + f.size + "px (“" + f.name + "”)" + (f.n > 1 ? ", and " + (f.n - 1) + " more like it" : ""); delete f.n; delete f.size; delete f.name; out.push(f); }
  }

  // ── 6. text contrast (not for Graphite: Bear's own colours, kept on purpose) ──
  const rgba = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const over = (top, under) => { const a = top[3]; return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1]; };
  const pageBg = rgba(cs(document.body).backgroundColor) && rgba(cs(document.body).backgroundColor)[3] > 0 ? rgba(cs(document.body).backgroundColor) : rgba(cs(document.documentElement).backgroundColor) || [255, 255, 255, 1];
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const s = cs(e);
      if (s.backgroundImage && s.backgroundImage !== "none" && !/url\(/.test(s.backgroundImage)) return null; // a gradient: can't tell
      const c = rgba(s.backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 0.99) break; }
    }
    let base = layers.length && layers[layers.length - 1][3] >= 0.99 ? layers.pop() : pageBg;
    while (layers.length) base = over(layers.pop(), base);
    return base;
  };
  const cseen = new Set();
  for (const el of o.contrast === false ? [] : all) {
    if (!inFront(el) || !ownText(el) || !visible(el) || el.closest("button:disabled, [aria-disabled=true], .cm-editor, mark")) continue;
    const s = cs(el);
    let fg = rgba(s.color);
    if (!fg) continue;
    let op = 1;
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) op *= +cs(e).opacity;
    if (op < 0.6) continue; // dimmed on purpose (disabled-looking)
    const bg = bgOf(el);
    if (!bg) continue;
    fg = over([fg[0], fg[1], fg[2], fg[3] * op], bg);
    const L1 = lum(fg), L2 = lum(bg);
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(s.fontSize), bold = +s.fontWeight >= 700;
    const need = px >= 24 || (bold && px >= 18.66) ? 3 : 4.5;
    if (ratio < need) {
      const key = sel(el) + s.color + ratio.toFixed(1);
      if (cseen.has(key)) continue;
      cseen.add(key);
      add("contrast", ratio < 3 ? "medium" : "low", "Contrast " + ratio.toFixed(2) + ":1 (needs " + need + "): “" + label(el).slice(0, 40) + "”", el);
    }
  }

  // ── 7. under the status bar or in the home indicator's strip ─
  if (o.safeTop || o.safeBottom) {
    for (const el of floating) {
      const r = el.getBoundingClientRect();
      for (const t of el.querySelectorAll("a[href], button, input, [role=button]")) {
        if (!visible(t)) continue;
        let scrolls = false; // in a list that scrolls, the finger brings it up first
        for (let e = t.parentElement; e && e !== el.parentElement; e = e.parentElement) { const st = cs(e); if (/(auto|scroll)/.test(st.overflowY) && e.scrollHeight > e.clientHeight + 2) { scrolls = true; break; } }
        if (scrolls) continue;
        const q = t.getBoundingClientRect();
        if (o.safeBottom && !o.kb && q.bottom > H - o.safeBottom + 1 && q.top < H) add("safe-area", "high", "A button in the home indicator's strip (iOS holds taps there back): “" + label(t) + "”", t);
        if (o.safeTop && q.top < o.safeTop - 1 && q.bottom > 0) add("safe-area", "high", "A button under the status bar: “" + label(t) + "”", t);
      }
      void r;
    }
  }

  // ── 8. Hebrew text laid out left to right ───────────────────
  const firstStrong = (t) => { const m = t.match(/[A-Za-zÀ-ɏ֐-׿؀-ۿ]/); return m ? (/[֐-ۿ]/.test(m[0]) ? "rtl" : "ltr") : null; };
  for (const el of all) {
    if (!inFront(el) || !visible(el) || el.closest(".cm-editor")) continue;
    const s = cs(el);
    if (!/^(block|list-item|table-cell|flex|grid)$/.test(s.display)) continue;
    const t = (el.innerText || "").trim();
    if (!t || t.length > 400 || !/\s/.test(t) || firstStrong(t) !== "rtl") continue; // one word reads the same either way
    if (el.children.length > 0 && [...el.children].some((c) => /^(block|list-item|flex|grid)$/.test(cs(c).display))) continue; // a container: its blocks are checked
    if (s.direction === "ltr" && /^(start|left|-webkit-auto)$/.test(s.textAlign)) add("rtl", "medium", "Hebrew laid out left to right: “" + t.slice(0, 40) + "”", el);
  }

  // ── 9. text on top of other text ────────────────────────────
  const pinned = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentElement) if (["fixed", "sticky"].includes(cs(e).position)) return true; return false; };
  const texts = all.filter((el) => inFront(el) && ownText(el) && visible(el) && !pinned(el) && !el.closest(".cm-editor, svg, [aria-hidden=true]")).slice(0, 700);
  const clipOf = (el) => {
    let c = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let e = el; e && e.nodeType === 1 && e !== document.body; e = e.parentElement) {
      const s = cs(e);
      if (s.overflowX !== "visible" || s.overflowY !== "visible" || s.webkitLineClamp !== "none") {
        const r = e.getBoundingClientRect();
        c = { left: Math.max(c.left, r.left), top: Math.max(c.top, r.top), right: Math.min(c.right, r.right), bottom: Math.min(c.bottom, r.bottom) };
      }
    }
    return c;
  };
  const rects = texts.map((el) => {
    const rg = document.createRange(); rg.selectNodeContents(el);
    const c = clipOf(el);
    return [...rg.getClientRects()].map((r) => {
      const left = Math.max(r.left, c.left), top = Math.max(r.top, c.top), right = Math.min(r.right, c.right), bottom = Math.min(r.bottom, c.bottom);
      return { left, top, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    }).filter((r) => r.width > 1 && r.height > 1);
  });
  const hit = (ra, rb) => {
    const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
    return w > 4 && h > 4 && w * h > 0.25 * Math.min(ra.width * ra.height, rb.width * rb.height) ? { left: Math.max(ra.left, rb.left), top: Math.max(ra.top, rb.top), width: w, height: h } : null;
  };
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    if (a.contains(b) || b.contains(a)) continue;
    let found = null;
    for (const ra of rects[i]) { for (const rb of rects[j]) { found = hit(ra, rb); if (found) break; } if (found) break; }
    if (found) add("text-overlap", "high", "Text on top of text: “" + label(a).slice(0, 30) + "” and “" + label(b).slice(0, 30) + "”", a, found);
  }

  // ── 10. broken images, buttons without a name ──────────────
  for (const img of document.querySelectorAll("img")) {
    if (inFront(img) && visible(img) && img.complete && img.naturalWidth === 0 && !/^https?:/.test(img.currentSrc || img.src)) add("image", "medium", "An image didn't load: " + (img.getAttribute("src") || "").slice(0, 60), img);
  }
  for (const b of document.querySelectorAll("button, a[href], [role=button]")) {
    if (!inFront(b) || !visible(b)) continue;
    if (!label(b) && !b.querySelector("img[alt]:not([alt=''])")) add("no-name", "low", "A button with no name (VoiceOver reads nothing)", b);
  }
  return out;
};
`;
