/* Every screen the UI audit visits: a route, then steps (taps, keys, a sheet, the keyboard), on the devices it
   applies to. `bottom` also checks the page scrolled to its end (the last item under a bottom bar). A step that
   finds the app not doing what it should calls `fail` (a finding of its own). */
import { sleep, type Page } from "./chrome.ts";

export interface Ctx {
  p: Page;
  today: string;
  train: { workout?: string; routine?: string };
  fail: (message: string) => void;
}

export type DeviceKind = "phone" | "tablet" | "mac";

export interface Screen {
  id: string;
  name: string;
  hash: string | ((c: Ctx) => string);
  /** the device kinds it applies to (default: all) */
  on?: DeviceKind[];
  steps?: (c: Ctx) => Promise<void>;
  bottom?: boolean;
  /** Finance: unlock it with the PIN first */
  finance?: boolean;
  /** signed in, the vault on the sync service */
  hub?: boolean;
  /** in the short list run for the extra themes and accents */
  core?: boolean;
}

const doc = (path: string) => `#doc/${path.split("/").map(encodeURIComponent).join("/")}`;
const sheet = (r: unknown) => async ({ p }: Ctx) => { await p.eval(`__audit.sheet(${JSON.stringify(r)})`); await sleep(700); };

/** Add the made-up EPUB (scripts/ui-audit/epub.ts) and open it in the reader. */
/** A Google key on this device with voices and translation on (the word drawer, PLAN.md §45). */
async function googleKeyOn(p: Ctx["p"]) {
  await p.eval(`(() => { localStorage.setItem("knowledgePath.googleKey", "AIzaAudit"); localStorage.setItem("knowledgePath.google", JSON.stringify({ on: true, voice: {} }));
    dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.googleKey", newValue: "AIzaAudit" })); dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.google" })); })()`);
}

/** Selects one word in the first element matching `sel` that has it, and waits for the drawer. */
async function selectIn(p: Ctx["p"], sel: string, word: string) {
  await p.eval(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.includes(${JSON.stringify(word)})); el.scrollIntoView({ block: "center" });
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let t = w.nextNode(); while (t && !t.data.includes(${JSON.stringify(word)})) t = w.nextNode();
    const at = t.data.indexOf(${JSON.stringify(word)}); const r = document.createRange(); r.setStart(t, at); r.setEnd(t, at + ${word.length});
    const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); })()`);
  await sleep(1200);
}

/** Selects one word in the EPUB's second paragraph, as a double-tap would, and waits for the drawer. */
async function selectWord(p: Ctx["p"], word: string) {
  await p.eval(`(() => { const p = document.querySelectorAll(".epub-text p")[1]; const t = p.firstChild; const at = t.data.indexOf(${JSON.stringify(word)});
    const r = document.createRange(); r.setStart(t, at); r.setEnd(t, at + ${word.length}); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); })()`);
  await sleep(1200);
}

/** Turns the EPUB's pages until its footnote link (chapter 1's) is on the page shown. */
async function toFootnote(c: Ctx) {
  for (let i = 0; i < 12 && !(await c.p.eval<boolean>(`(() => { const a = document.querySelector('.epub-text a[data-href*="notes"]'); const b = document.querySelector(".epub-text").getBoundingClientRect(); const r = a?.getBoundingClientRect(); return !!r && r.left >= b.left && r.right <= b.right; })()`)); i++) { await c.p.key("ArrowRight"); await sleep(150); }
}

async function openEpub(c: Ctx, hebrew = false) {
  await c.p.eval(`__audit.epub(${hebrew}).then((p) => __audit.sheet({ kind: "epub", path: p }))`);
  await sleep(1500);
}
async function openPdf(c: Ctx, rtl = false) {
  await c.p.eval(`__audit.pdf(${rtl}).then((p) => __audit.sheet({ kind: "pdf", path: p }))`);
  await sleep(2000);
}
/** A finger over a reader's page (.epub-view, .pdf-view), from and to parts of its width and height. */
async function swipe(c: Ctx, view: string, from: [number, number], to: [number, number], hold = false) {
  const r = await c.p.eval<{ x: number; y: number; w: number; h: number }>(`(() => { const r = document.querySelector(${JSON.stringify(view)}).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
  const at = (a: [number, number]): [number, number] => [Math.round(r.x + a[0] * r.w), Math.round(r.y + a[1] * r.h)];
  const a = at(from), b = at(to), n = 14;
  await c.p.drag(Array.from({ length: n + 1 }, (_, i) => [Math.round(a[0] + ((b[0] - a[0]) * i) / n), Math.round(a[1] + ((b[1] - a[1]) * i) / n)] as [number, number]), hold);
}
const curling = (c: Ctx) => c.p.eval<boolean>(`!!document.querySelector(".curl-stage.on")`);
/** Finance's made-up market: holdings and a tracked pension, with prices. */
const market = async ({ p }: Ctx) => { await p.eval(`__audit.financeMarket()`); await sleep(700); };
/** Finance's made-up RSUs (an investment "audit-rsu"). */
const rsu = async ({ p }: Ctx) => { await p.eval(`__audit.financeRsu()`); await sleep(700); };
/** run.ts's PASS */
const AUDIT_PASS = "audit passphrase";
/** The PIN lock on, PIN 482915 (PLAN.md §58). */
const pinLock = async ({ p }: Ctx, locked: boolean) => { await p.eval(`__audit.pinLock(${JSON.stringify(AUDIT_PASS)}, ${locked})`); await sleep(400); };
async function typePin(c: Ctx, pin: string, within = "body") {
  const ok = await c.p.eval<boolean>(`(() => { const i = document.querySelector(${JSON.stringify(within + " .note-pin-input")}); i?.focus(); return !!i; })()`);
  if (!ok) { c.fail("No field for the PIN"); return false; }
  await c.p.type(pin); await sleep(150);
  return true;
}
/** Turning it on, up to choosing the PIN. */
async function notelockTo(c: Ctx) {
  await sheet({ kind: "noteLock" })(c);
  if (!(await c.p.tapText("Go on", "dialog[open]"))) return c.fail("No Go on");
  await sleep(250);
  await c.p.eval(`document.querySelector("dialog[open] input[type=password]").focus()`);
  await c.p.type(AUDIT_PASS); await sleep(150);
  if (!(await c.p.tapText("Go on", "dialog[open]"))) return c.fail("No Go on after the passphrase");
  await sleep(250);
}
const isOpen = (p: Page) => p.eval<boolean>(`!!document.querySelector("dialog[open]")`);
/** The + sheet with a note typed in it. */
const typedNote = (text: string) => async (c: Ctx) => {
  await sheet({ kind: "capture", init: {} })(c);
  await c.p.eval(`document.querySelector("dialog[open] textarea").focus()`);
  await c.p.type(text);
  await sleep(300);
  const head = await c.p.eval<string>(`[...document.querySelectorAll("dialog[open] .card-head button")].map((b) => b.textContent).join()`);
  if (head !== "Cancel,Save") c.fail(`The sheet's head has ${head}, not Cancel and Save`);
};
/** Open a popup, then tap a link outside it: the tap should only close the popup, not open the link under it. */
const tapOut = (opener: string, popup: string) => async ({ p, fail }: Ctx) => {
  if (!(await p.tap(opener))) return fail(`No ${opener} to open`);
  await sleep(500);
  const t = await p.eval<[number, number] | null>(`(() => {
    const pr = document.querySelector(${JSON.stringify(popup)})?.getBoundingClientRect();
    if (!pr) return null;
    for (const a of document.querySelectorAll(".main a[href^='#']")) {
      const r = a.getBoundingClientRect(); if (r.width < 20 || r.height < 14 || r.top < 60 || r.bottom > innerHeight - 90) continue;
      const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (x > pr.left && x < pr.right && y > pr.top && y < pr.bottom) continue;
      return [x, y];
    }
    return null; })()`);
  if (!t) return fail(`${popup} didn't open, or no link outside it`);
  const before = await p.eval<string>("location.hash");
  await p.tapAt(t[0], t[1]);
  await sleep(700);
  if ((await p.eval<string>("location.hash")) !== before) fail(`A tap outside ${popup} opened the link under it`);
  if (await p.eval<boolean>(`!!document.querySelector(${JSON.stringify(popup)})`)) fail(`A tap outside ${popup} didn't close it`);
};

/** The note editor open, the caret in it and (touch) the on-screen keyboard up: the viewport ~340px shorter. */
/** Read the note aloud: its Listen button, or on a phone Listen in its More menu. */
async function startListen({ p, fail }: Ctx) {
  if (!(await p.tap(`.head-tools button[aria-label="Listen"]`))) {
    // a note's Listen is in its ⋯ menu (PLAN.md §33)
    if (!(await p.tap(`.note-top .menu > button`))) return fail("No Listen button and no ⋯ menu");
    await sleep(300);
    if (!(await p.tapText("Listen", ".menu-list"))) return fail("No Listen in the ⋯ menu");
  }
  if (!(await p.waitFor(`document.querySelector(".listen-dock")`, 3000))) fail("The reading dock didn't show");
  await p.eval(`__audit.hideToast()`).catch(() => {});
  await sleep(400);
}
/** Every button of the reading dock can be tapped (nothing floating over it: the keyboard bar, the floating Done). */
async function dockFree({ p, fail }: Ctx) {
  await sleep(600);
  const hidden = await p.eval<string[]>(`[...document.querySelectorAll(".listen-dock button")].flatMap((b) => {
    const r = b.getBoundingClientRect(); if (!r.width) return [];
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return b.contains(e) ? [] : [(b.getAttribute("aria-label") || b.textContent.trim()) + " under " + (e ? e.className || e.tagName : "nothing")];
  })`);
  if (hidden.length) fail("The reading dock is covered: " + hidden.join("; "));
}

async function editNote({ p, fail }: Ctx) {
  // Notes open in the editor (no Edit button since milestone 117).
  if (await p.eval<boolean>(`!!document.querySelector('button[aria-pressed][title*="⌘E"]')`)) fail("A note still has an Edit button");
  if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) { fail("The note didn't open in the editor"); return; }
  await sleep(400);
  if (p.device.touch && p.device.width < 768) {
    await p.tap(".cm-content .cm-line:nth-child(3)");
    await sleep(200);
    await p.setViewport(p.device.height - 336);
    await sleep(900);
    const up = await p.eval<boolean>(`document.documentElement.classList.contains("kb-up")`);
    if (!up) fail("With the keyboard up, html.kb-up isn't set (the tab bar and + would show above the keyboard)");
    const bar = await p.eval<boolean>(`!!document.querySelector(".kb-bar")`);
    if (!bar) fail("The keyboard bar didn't show while editing on a touch screen");
  } else {
    await p.tap(".cm-content .cm-line:nth-child(3)");
    await sleep(300);
  }
}

/** A finger along a page's row in a list, `dx` px sideways (PLAN.md §60); the row's box before it. */
const rowOf = (title: string) => `[...document.querySelectorAll(".item-list .item-row")].find((r) => r.querySelector(".nl-title, .item-title")?.textContent === ${JSON.stringify(title)})`;
async function swipeRow({ p, fail }: Ctx, title: string, dx: number, dy = 0) {
  const r = await p.eval<{ l: number; r: number; y: number } | null>(`(() => { const e = ${rowOf(title)}; if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2 }; })()`);
  if (!r) { fail(`No row for ${title}`); return; }
  await sleep(250); // the scroll event of scrollIntoView, which closes an open row
  const x0 = dx > 0 ? r.l + 40 : r.r - 30, n = 12;
  await p.drag(Array.from({ length: n + 1 }, (_, i): [number, number] => [x0 + (dx * i) / n, r.y + (dy * i) / n]));
  await sleep(500);
}
/** Two fingers on a trackpad over a note's row; `stay`: don't wait for the gesture to end. */
async function wheelRow({ p, fail }: Ctx, title: string, moves: [number, number][], stay = false) {
  const at = await p.eval<[number, number] | null>(`(() => { const e = ${rowOf(title)}; if (!e) return null; e.scrollIntoView({ block: "center" }); const b = e.parentElement.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`);
  if (!at) { fail(`No row for ${title}`); return; }
  await sleep(250);
  await p.wheel(at[0], at[1], moves);
  if (!stay) await sleep(600);
}
const times = (n: number, m: [number, number]) => Array.from({ length: n }, () => m);
/** The row's three buttons showing: by a finger, or a trackpad. */
const openSwipe = (c: Ctx, title: string) => (c.p.device.touch ? swipeRow(c, title, -170) : wheelRow(c, title, times(12, [16, 1])));
const swipeOpen = (p: Ctx["p"]) => p.eval<string>(`[...document.querySelectorAll(".swipe-acts")].map((a) => [...a.querySelectorAll(".swipe-btn")].map((b) => b.textContent).join(" ")).join(" | ")`);

/** A row opened in another list, its More menu read and left open for the picture. */
async function moreOf(c: Ctx, title: string, want: string) {
  await openSwipe(c, title);
  if ((await swipeOpen(c.p)) !== "Remind More Delete") return c.fail("The buttons didn't show: " + (await swipeOpen(c.p)));
  await c.p.tapText("More", ".swipe-acts"); await sleep(400);
  const items = await c.p.eval<string>(`[...document.querySelectorAll(".menu-list button")].map((b) => b.textContent).join(", ")`);
  if (items !== want) c.fail("The More menu has: " + items);
}

const PICKABLE = ".main .item-row.picking, .main [role=checkbox], .main .entry .entry-toggle";
async function selectTwo({ p, fail }: Ctx) {
  // Notes has Select in its list's ⋯ menu (PLAN.md §33)
  const inMenu = await p.eval<boolean>(`!!document.querySelector(".nlist-tools .menu > button")`);
  if (inMenu) { await p.tap(".nlist-tools .menu > button"); await sleep(300); }
  if (!(await p.tapText(inMenu ? "Select notes" : "Select", inMenu ? ".nlist-tools" : ".main"))) { fail("No Select button"); return; }
  await sleep(300);
  const n = await p.eval<number>(`document.querySelectorAll(${JSON.stringify(PICKABLE)}).length`);
  if (!n) { fail("Select mode shows nothing to pick"); return; }
  for (const i of [0, 1]) { // each scrolled to the middle, clear of the select bar
    const c = await p.eval<[number, number] | null>(`(() => { const r = [...document.querySelectorAll(${JSON.stringify(PICKABLE)})][${i}]; if (!r) return null; r.scrollIntoView({ block: "center" }); const b = r.getBoundingClientRect(); return [b.left + b.width / 2, b.top + Math.min(b.height / 2, 30)]; })()`);
    if (c) { await sleep(150); await p.tapAt(c[0], c[1]); await sleep(250); }
  }
  const picked = await p.eval<string>(`(document.querySelector(".select-bar")?.textContent || "")`);
  if (!/2 selected|2\b/.test(picked)) fail(`After tapping two items the bar says “${picked.trim().slice(0, 40)}”`);
}

/** A saved rsarchive.org link's page; with `says`, its EPUB asked for and the page saying so. */
async function rsarchive(c: Ctx, ga: number, says?: string): Promise<boolean> {
  const path = await c.p.eval<string>(`__audit.rsarchive(${ga})`);
  await c.p.eval(`location.hash = "#doc/" + ${JSON.stringify(path)}.split("/").map(encodeURIComponent).join("/")`);
  await sleep(900);
  const main = () => c.p.eval<string>(`document.querySelector(".main")?.innerText ?? ""`);
  if (/Make it a book/.test(await main())) c.fail("The page still offers to make chapter notes");
  if (!says) { if (!/Make the EPUB/.test(await main())) c.fail("No Make the EPUB on an rsarchive.org link"); return true; }
  if (!(await c.p.tapText("Make the EPUB", ".recipe-nudge"))) { c.fail("No Make the EPUB button"); return false; }
  await sleep(700);
  if ((await main()).includes(says)) return true;
  c.fail(`The page doesn't say "${says}"`);
  return false;
}

/** A writing piece's tools start folded on a phone (WritingPanel). */
const unfold = async (p: Ctx["p"]) => { await p.eval(`document.querySelector('.write-fold-btn[aria-expanded="false"]')?.click()`); await sleep(300); };

export const SCREENS: Screen[] = [
  // ── the main pages ──────────────────────────────────────────
  { id: "home", name: "Home", hash: "#home", bottom: true, core: true },
  { id: "topics", name: "Topics", hash: "#topics", bottom: true },
  { id: "topic", name: "A topic (Longevity)", hash: "#topics/Longevity", bottom: true },
  { id: "subtopic", name: "A subtopic (Longevity/Sleep)", hash: "#topics/Longevity/Sleep" },
  { id: "topic-roadmap", name: "A roadmap draft to review (Explore → Roadmap)", hash: "#topics/Longevity", bottom: true, steps: async ({ p, fail }) => {
    // on a phone the tab can sit under the tab bar: bring it up first
    await p.eval(`document.querySelector(".explore-tabs")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    if (!(await p.tap(`.explore-tabs button[role="tab"]:nth-child(2)`))) return fail("No Roadmap tab in Explore");
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".roadmap-draft .draft-steps li")`))) fail("The draft didn't show");
    await p.eval(`document.querySelector(".roadmap-draft")?.scrollIntoView({ block: "start" })`);
    await sleep(300);
  } },
  { id: "topic-timeline", name: "A topic's Timeline (Eras)", hash: "#topics/Eras", steps: async ({ p, fail }) => {
    const tabs = `.tabs[aria-label="In this topic"]`;
    await p.eval(`document.querySelector(${JSON.stringify(tabs)})?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    if (!(await p.tapText("Timeline", tabs))) return fail("No Timeline tab on the topic page");
    await sleep(500);
    const bars = await p.eval<number>(`document.querySelectorAll(".topic-timeline .life-bar").length`);
    if (bars < 6) fail(`The timeline shows ${bars} bars (expected the eras, 4 links, a note and a person)`);
    if (!(await p.eval<boolean>(`!!document.querySelector(".topic-timeline .life-bar.era")`))) fail("No subtopic era band");
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".topic-timeline .chip")].some((c) => c.textContent.includes("A Short History"))`))) fail("A link without a period isn't under No period yet");
    await p.eval(`document.querySelector(".topic-timeline")?.scrollIntoView({ block: "start" })`);
    await sleep(300);
  } },
  { id: "topic-he", name: "A Hebrew topic", hash: `#topics/${encodeURIComponent("פסיכולוגיה")}` },
  { id: "library", name: "Library", hash: "#library", bottom: true, core: true },
  { id: "notes", name: "Notes", hash: "#notes", bottom: true },
  { id: "journal", name: "Journal", hash: "#notes/journal", bottom: true },
  { id: "tags", name: "Notes with the sections shown (#notes/tags; a sheet on a phone)", hash: "#notes/tags" },
  { id: "notes-todo", name: "Notes → Todo", hash: "#notes", steps: async ({ p, fail }) => {
    if (!(await p.eval<boolean>(`!!document.querySelector(".notes-nav, .side-notes")`)) && !(await p.tap(".notes-pick"))) return fail("No sections column and no section button");
    await sleep(500);
    if (!(await p.tapText("Todo", ".nn"))) return fail("No Todo section");
    await sleep(500);
    if (await isOpen(p)) fail("Picking a section didn't close the sheet");
    const titles = await p.eval<string[]>(`[...document.querySelectorAll(".nlist-row .nl-title")].map((e) => e.textContent)`);
    if (!titles.length) fail("Todo lists nothing (the fixture has notes with tasks)");
  } },
  { id: "swipe-left", name: "A note swiped left: Remind, More, Delete", hash: "#notes", on: ["phone", "tablet"], core: true, steps: async (c) => {
    await swipeRow(c, "App ideas", -170);
    if ((await swipeOpen(c.p)) !== "Remind More Delete") c.fail("Swiping left didn't show the three buttons: " + (await swipeOpen(c.p)));
    // another row's swipe closes this one
    await swipeRow(c, "Remind me", -170);
    const n = await c.p.eval<number>(`document.querySelectorAll(".swipe-acts").length`);
    if (n !== 1) c.fail(`${n} rows are open, not one`);
  } },
  { id: "swipe-right", name: "A note swiped right: Pin", hash: "#notes", on: ["phone", "tablet"], steps: async (c) => {
    await swipeRow(c, "App ideas", 75);
    if ((await swipeOpen(c.p)) !== "Pin") c.fail("Swiping right didn't show Pin: " + (await swipeOpen(c.p)));
  } },
  { id: "swipe-he", name: "A Hebrew note swiped: the same sides", hash: "#notes", on: ["phone"], steps: async (c) => {
    await swipeRow(c, "מחשבות על הרגלים", -170);
    if ((await swipeOpen(c.p)) !== "Remind More Delete") c.fail("The buttons of a Hebrew note are on the wrong side");
  } },
  { id: "swipe-pin", name: "A long swipe right pins at once", hash: "#notes", on: ["phone", "tablet"], steps: async (c) => {
    await swipeRow(c, "App ideas", 370);
    if (!/^pinned:/m.test(await c.p.eval<string>(`__audit.read("Notes/App ideas.md")`))) c.fail("A long swipe didn't pin the note");
    if (await swipeOpen(c.p)) c.fail("The row stayed open after pinning");
    if ((await c.p.eval<string>("location.hash")) !== "#notes") c.fail("The swipe opened the note");
  } },
  { id: "swipe-delete", name: "A long swipe left asks before deleting", hash: "#notes", on: ["phone"], steps: async (c) => {
    await swipeRow(c, "App ideas", -330);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog[open]")?.textContent.includes("Delete “App ideas”?")`))) c.fail("Deleting didn't ask first");
  } },
  { id: "swipe-more", name: "A swiped note's More menu", hash: "#notes", steps: async (c) => {
    await openSwipe(c, "App ideas");
    if (!(await c.p.tapText("More", ".swipe-acts"))) return c.fail("No More button");
    await sleep(400);
    const items = await c.p.eval<string>(`[...document.querySelectorAll(".menu-list button")].map((b) => b.textContent).join(", ")`);
    if (items !== "Lock, Move to folder…, Add a topic…, Select") c.fail("The More menu has: " + items);
    // the whole list is on top, not clipped by the row
    const covered = await c.p.eval<boolean>(`[...document.querySelectorAll(".menu-list button")].some((b) => { const r = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); })`);
    if (covered) c.fail("The More menu is covered or cut");
  } },
  { id: "swipe-folder", name: "More → Move to folder", hash: "#notes", steps: async (c) => {
    await openSwipe(c, "App ideas");
    await c.p.tapText("More", ".swipe-acts"); await sleep(300);
    if (!(await c.p.tapText("Move to folder…", ".menu-list"))) return c.fail("No Move to folder");
    await sleep(600);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog[open]")?.textContent.includes("Move to a folder")`))) c.fail("The folder sheet didn't open");
  } },
  { id: "swipe-select", name: "More → Select picks the note", hash: "#notes", steps: async (c) => {
    await openSwipe(c, "App ideas");
    await c.p.tapText("More", ".swipe-acts"); await sleep(300);
    await c.p.tapText("Select", ".menu-list"); await sleep(400);
    if (!(await c.p.eval<string>(`document.querySelector(".select-bar")?.textContent || ""`)).includes("1 selected")) c.fail("Select didn't start with the note picked");
  } },
  { id: "swipe-tap-out", name: "A tap elsewhere closes a swiped note and opens nothing", hash: "#notes", steps: async (c) => {
    const other = async (title: string) => { const at = await c.p.eval<[number, number]>(`(() => { const r = ${rowOf(title)}.getBoundingClientRect(); return [r.left + 60, r.top + 20]; })()`); await c.p.tapAt(at[0], at[1]); await sleep(500); };
    await openSwipe(c, "App ideas");
    await other("Remind me");
    if (await swipeOpen(c.p)) c.fail("A tap on another note didn't close the row");
    await openSwipe(c, "App ideas");
    await other("App ideas");
    if (await swipeOpen(c.p)) c.fail("A tap on the row itself didn't close it");
    await openSwipe(c, "App ideas");
    await c.p.key("Escape"); await sleep(400);
    if (await swipeOpen(c.p)) c.fail("Esc didn't close the row");
    if ((await c.p.eval<string>("location.hash")) !== "#notes") c.fail("Closing the row opened a note");
    await other("App ideas");
    if (!(await c.p.eval<string>("location.hash")).startsWith("#doc/")) c.fail("The next tap didn't open the note");
  } },
  { id: "swipe-pad", name: "A trackpad's sideways scroll shows the buttons, and runs nothing", hash: "#notes", on: ["mac"], core: true, steps: async (c) => {
    const { p, fail } = c, bad = async (want: string, what: string) => { const got = await swipeOpen(p); if (got !== want) fail(`${what}: “${got}”, not “${want}”`); };
    await p.eval(`addEventListener("wheel", (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) (window.__held ??= []).push(e.defaultPrevented); })`);
    await wheelRow(c, "App ideas", times(20, [1, 14]));
    await bad("", "Scrolling down");
    await wheelRow(c, "App ideas", times(60, [-40, 0])); // far to the right, momentum and all
    await bad("Pin", "Scrolling right");
    if (/^pinned:/m.test(await p.eval<string>(`__audit.read("Notes/App ideas.md")`))) fail("A trackpad pinned the note by itself");
    await wheelRow(c, "App ideas", times(40, [30, 0])); // back, with momentum to spare
    await bad("", "Scrolling back crossed to the other side");
    await wheelRow(c, "App ideas", times(12, [16, 1]), true);
    await p.key("Escape");
    await wheelRow(c, "App ideas", times(10, [12, 0]));
    await wheelRow(c, "Remind me", times(3, [6, 0]));
    await bad("", "A small scroll");
    await wheelRow(c, "App ideas", times(60, [40, 0]));
    await bad("Remind More Delete", "Scrolling left");
    const top = () => p.eval<number>(`Math.round(document.querySelector(".notes-list-col").scrollTop + scrollY)`);
    const from = await top();
    await wheelRow(c, "App ideas", times(20, [0, 10]));
    await bad("", "Scrolling down over an open row");
    if ((await top()) < from + 150) fail(`The list stuck: it scrolled ${(await top()) - from}px of 200`);
    await wheelRow(c, "App ideas", times(12, [16, 1])); // open for the picture
    if (await p.eval<boolean>(`!!document.querySelector("dialog[open]")`)) fail("A trackpad asked to delete the note");
    const held = await p.eval<boolean[]>(`window.__held ?? []`);
    if (!held.length || held.includes(false)) fail(`The browser got ${held.filter((h) => !h).length} of ${held.length} sideways scrolls (it would go Back)`);
    if ((await p.eval<string>("location.hash")) !== "#notes") fail("The page changed");
  } },
  { id: "swipe-pad-quick", name: "Trackpad flicks one after another, each through the last one's momentum", hash: "#notes", on: ["mac"], steps: async (c) => {
    const { p, fail } = c;
    // a flick, its momentum cut short by the next one
    const flick = (dir: number): [number, number][] => [4, 12, 26, 36, 30, 24, 20, 17, 14, 12, 10, 8, 7, 6, 5, 4, 4, 3, 3].map((n): [number, number] => [n * dir, 0]);
    await wheelRow(c, "App ideas", [], true);
    const at = (await p.eval<[number, number]>(`(() => { const b = ${rowOf("App ideas")}.parentElement.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; })()`));
    const x = () => p.eval<number>(`Math.round(new DOMMatrix(getComputedStyle(${rowOf("App ideas")}).transform).m41)`);
    const steps: [number, string, (x: number) => boolean][] = [
      [1, "left: the three buttons", (v) => v < -150], [-1, "right: closed", (v) => Math.abs(v) < 5], [-1, "right again: Pin", (v) => v > 50],
      [1, "left: closed", (v) => Math.abs(v) < 5], [1, "left again: the three buttons", (v) => v < -150], [-1, "right: closed", (v) => Math.abs(v) < 5], [1, "left: the three buttons", (v) => v < -150],
    ];
    for (const [i, [dir, what, ok]] of steps.entries()) {
      await p.wheel(at[0], at[1], flick(dir));
      const v = await x();
      if (!ok(v)) fail(`Flick ${i + 1}, ${what}: the row is at ${v}px`);
    }
  } },
  { id: "swipe-delete-open", name: "The open note deleted from the list: back to the list", hash: doc("Notes/App ideas.md"), on: ["mac", "tablet"], steps: async (c) => {
    if (!(await c.p.waitFor(`document.querySelector(".notes-list-col")`, 1500))) return; // an iPad upright: the note alone
    await sleep(500);
    await openSwipe(c, "App ideas");
    await c.p.tapText("Delete", ".swipe-acts"); await sleep(500);
    if (!(await c.p.tapText("Delete", "dialog[open]"))) return c.fail("Deleting didn't ask first");
    await sleep(700);
    if ((await c.p.eval<string>("location.hash")) !== "#notes") c.fail("The deleted note's page stayed open");
    if (await c.p.eval<boolean>(`!!(${rowOf("App ideas")})`)) c.fail("The deleted note is still in the list");
  } },
  { id: "swipe-journal", name: "A journal day swiped", hash: "#notes/journal", steps: async (c) => {
    const day = await c.p.eval<string>(`document.querySelector(".item-list .item-title").textContent`);
    await moreOf(c, day, "Lock, Add a topic…, Select");
    await c.p.key("Escape"); await sleep(300); await c.p.key("Escape"); await sleep(400);
    await openSwipe(c, day);
    await c.p.tapText("Delete", ".swipe-acts"); await sleep(500);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog[open]")?.textContent.includes("Delete the entry for")`))) c.fail("Deleting a day didn't ask by its date");
  } },
  { id: "swipe-library", name: "A saved link swiped: More", hash: "#library", steps: (c) => moreOf(c, "Why We Sleep", "Set status…, Add a topic…, Select") },
  { id: "swipe-library-status", name: "A saved link swiped: its status set, then pinned", hash: "#library", steps: async (c) => {
    await moreOf(c, "Why We Sleep", "Set status…, Add a topic…, Select");
    await c.p.tapText("Set status…", ".menu-list"); await sleep(600);
    if (!(await c.p.tapText("Done", "dialog[open] .bulk-list"))) return c.fail("No choice of status");
    await sleep(600);
    const file = () => c.p.eval<string>(`__audit.read("Resources/Why We Sleep.md")`);
    if (!/^status: done/m.test(await file())) c.fail("The status wasn't set");
    if (c.p.device.touch) await swipeRow(c, "Why We Sleep", 75); else await wheelRow(c, "Why We Sleep", times(8, [-16, 0]));
    if ((await swipeOpen(c.p)) !== "Pin") return c.fail("Swiping right didn't show Pin");
    await c.p.tapText("Pin", ".swipe-acts"); await sleep(500);
    if (!/^pinned:/m.test(await file())) c.fail("Pin didn't pin it");
    if ((await c.p.eval<string>("location.hash")) !== "#library") c.fail("The link's page opened");
  } },
  { id: "swipe-inbox", name: "An Inbox item swiped: More", hash: "#inbox", steps: (c) => moreOf(c, "Unsorted podcast episode", "Set status…, Add a topic…, Keep without a topic, Select") },
  { id: "swipe-inbox-topic", name: "An Inbox item swiped: filed under a topic", hash: "#inbox", steps: async (c) => {
    await moreOf(c, "Unsorted podcast episode", "Set status…, Add a topic…, Keep without a topic, Select");
    await c.p.tapText("Add a topic…", ".menu-list"); await sleep(600);
    if (!(await c.p.tapText("Sleep", "dialog[open] .bulk-list"))) return c.fail("No choice of topic");
    await sleep(700);
    if (await c.p.eval<boolean>(`!!(${rowOf("Unsorted podcast episode")}) || !!document.querySelector("dialog[open]")`)) c.fail("It didn't leave the Inbox, or the sheet stayed");
  } },
  { id: "swipe-scroll", name: "A slanted scroll opens nothing", hash: "#notes", on: ["phone"], steps: async (c) => {
    await swipeRow(c, "App ideas", -90, -160);
    if (await swipeOpen(c.p)) c.fail("A slanted scroll opened the row");
    if ((await c.p.eval<string>("location.hash")) !== "#notes") c.fail("A scroll opened a note");
  } },
  { id: "notes-tag", name: "Notes → a tag", hash: "#notes", steps: async ({ p, fail }) => {
    if (!(await p.eval<boolean>(`!!document.querySelector(".notes-nav, .side-notes")`)) && !(await p.tap(".notes-pick"))) return fail("No sections column and no section button");
    await sleep(500);
    if (!(await p.tap(`.nn-fold[aria-label="Show the tags under #ideas"]`))) return fail("#ideas has no arrow to show #ideas/app");
    await sleep(300);
    if (!(await p.tapText("app", ".nn"))) return fail("#ideas/app isn't under #ideas");
    await sleep(500);
    if (await isOpen(p)) fail("Picking a tag didn't close the sheet");
    const n = await p.eval<number>(`document.querySelectorAll(".nlist-row").length`);
    if (n !== 1) fail(`#ideas/app should list App ideas alone, not ${n} notes`);
    if (!(await p.eval<boolean>(`!!document.querySelector(".notes-nav, .side-notes")`)) && !(await p.tap(".notes-pick"))) return fail("No section button");
    await sleep(500);
    if (!(await p.tapText("dev", ".nn"))) return fail("No #dev tag among the sections");
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".nlist-row")`))) fail("#dev lists nothing");
  } },
  { id: "notes-tag-new", name: "A new note in a tag's section: the tag in its text, once", hash: "#notes", steps: async ({ p, fail }) => {
    await p.eval(`localStorage.setItem("knowledgePath.notesView", JSON.stringify({ ...JSON.parse(localStorage.getItem("knowledgePath.notesView") || "{}"), section: "tag:dev" }))`);
    await p.eval(`location.reload()`);
    if (!(await p.waitFor(`document.querySelector(".nlist-tools button[aria-label='New note']")`, 8000))) return fail("No New note button");
    await p.tap(`.nlist-tools button[aria-label='New note']`);
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The new note didn't open in the editor");
    await sleep(600);
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".cm-lp-tag")].some((t) => t.textContent === "#dev")`))) fail("The new note has no #dev in its text");
    if (await p.eval<boolean>(`[...document.querySelectorAll(".note-foot .hashtag-chip")].some((t) => t.textContent === "#dev")`)) fail("#dev shows again at the end of the note");
    if (await p.eval<boolean>(`document.activeElement?.closest?.(".cm-editor") != null`) && (await p.eval<number>(`(() => { const s = getSelection(); const l = s?.anchorNode && (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement)?.closest(".cm-line"); return l ? [...document.querySelectorAll(".cm-line")].indexOf(l) : -1; })()`)) !== 0) fail("The cursor isn't on the empty line above the tag");
  } },
  { id: "notes-tags-folded", name: "Notes with the Tags heading folded", hash: "#notes", steps: async ({ p, fail }) => {
    if (!(await p.eval<boolean>(`!!document.querySelector(".notes-nav, .side-notes")`)) && !(await p.tap(".notes-pick"))) return fail("No section button");
    await sleep(500);
    const tags = `[...document.querySelectorAll(".nn-head-btn")].find((b) => b.textContent.trim().startsWith("Tags"))`;
    if (!(await p.eval<boolean>(`!!(${tags})`))) return fail("The Tags heading isn't a button");
    await p.eval(`(${tags}).click()`);
    await sleep(300);
    if (await p.eval<boolean>(`[...document.querySelectorAll(".nn .nn-label")].some((l) => l.textContent === "dev")`)) fail("Folding Tags left the tags showing");
    if (await p.eval<string>(`(${tags})?.getAttribute("aria-expanded") ?? ""`) !== "false") fail("The Tags heading doesn't say it's folded");
  } },
  { id: "tag", name: "A tag", hash: "#tag/dev" },
  { id: "graph", name: "Graph", hash: "#notes/graph", steps: async () => { await sleep(1500); } },
  { id: "graph-settings", name: "Graph settings", hash: "#notes/graph", steps: async (c) => {
    await sleep(800);
    await c.p.eval(`document.querySelector('.graph-bar button[aria-label="Graph settings"]')?.click()`);
    await sleep(400);
    // .main.flat takes padding off cards; the floating panel must keep its own, or its switches touch its edge
    const inset = await c.p.eval<number>(`(() => { const s = document.querySelector(".graph-settings"), w = s?.querySelector(".switch, [role=switch]"); if (!s || !w) return -1; return s.getBoundingClientRect().right - w.getBoundingClientRect().right; })()`);
    if (inset < 8) c.fail(`The graph settings' switches are ${inset}px from the panel's edge`);
  } },
  { id: "inbox", name: "Inbox", hash: "#inbox", bottom: true },
  { id: "inbox-hover", name: "Inbox: a row under the mouse, clear of + Topic", hash: "#inbox", on: ["mac"], steps: async ({ p, fail }) => {
    const at = await p.eval<[number, number] | null>(`(() => { const r = document.querySelector(".inbox-item .item-row")?.getBoundingClientRect(); return r ? [r.left + r.width / 2, r.top + r.height / 2] : null; })()`);
    if (!at) return fail("No Inbox row");
    await p.hoverAt(at[0], at[1]);
    await sleep(300);
    const gap = await p.eval<number>(`(() => { const it = document.querySelector(".inbox-item"), row = it.querySelector(".item-row"), next = it.querySelector(".item-list ~ *"); return next.getBoundingClientRect().top - row.getBoundingClientRect().bottom; })()`);
    if (gap < 4) fail(`The hovered row's wash is ${Math.round(gap)}px from what comes under it`);
  } },
  { id: "feed", name: "Inbox → Feed", hash: "#inbox/feed", hub: true, bottom: true },
  { id: "feed-settings", name: "Feed settings", hash: "#inbox/feed/settings", hub: true, bottom: true },
  { id: "paths", name: "Study paths", hash: "#paths" },
  { id: "people", name: "People", hash: "#people", bottom: true },
  { id: "people-timeline", name: "People → Timeline", hash: "#people", steps: async ({ p, fail }) => { if (!(await p.tapText("Timeline"))) fail("No Timeline switch on People"); await sleep(500); } },
  { id: "habits", name: "Habits", hash: "#habits", bottom: true },
  { id: "habits-order", name: "Habits being reordered, and Home following", hash: "#habits", steps: async ({ p, fail }) => {
    await p.eval(`document.querySelector('button[aria-label="Reorder habits"]')?.click()`);
    await sleep(300);
    const names = (sel: string) => p.eval<string[]>(`[...document.querySelectorAll('${sel} .item-title')].map((x) => x.textContent)`);
    const before = await names(".habit-order");
    const [a, b] = await p.eval<[number, number][]>(`[...document.querySelectorAll(".habit-order .grip")].slice(1, 3).map((x) => { const r = x.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })`);
    if (!a || !b) return fail("No handles to reorder the habits by");
    await p.drag([a, [a[0], a[1] + 20], [b[0], b[1] + 10]]);
    await sleep(400);
    const after = await names(".habit-order");
    if (after.join() !== [before[0], before[2], before[1], ...before.slice(3)].join()) fail(`Dragging the second habit below the third gave ${after.join(", ")}`);
    await p.eval(`location.hash = "#home"`); await sleep(500);
    const home = await names(".habit-list");
    if (home.length < 3 || home.join() !== after.filter((x) => home.includes(x)).join()) fail(`Home's habits aren't in the order chosen: ${home.join(", ")}`);
    await p.eval(`location.hash = "#habits"`); await sleep(400);
    await p.eval(`document.querySelector('button[aria-label="Reorder habits"]')?.click()`); await sleep(300);
  } },
  { id: "recipes", name: "Recipes", hash: "#recipes", bottom: true },
  { id: "shopping", name: "Shopping list", hash: "#shopping", bottom: true },
  { id: "books", name: "Books → Reading", hash: "#books" },
  { id: "books-want", name: "Books → Want to read", hash: "#books/want" },
  { id: "books-read", name: "Books → Read", hash: "#books/read", bottom: true },
  { id: "books-kindle-in", name: "Books, the Kindle preview brought in", hash: "#books/kindle", steps: async ({ p, fail }) => {
    await p.eval(`__audit.booksPreview()`); await sleep(600);
    if (!(await p.tapText("Bring them in"))) fail("No Bring them in button");
    await sleep(600);
    const made = await p.eval(`__audit.read("Resources/The Overstory.md") ?? ""`) as string;
    if (!/kindle: B0AUDIT002/.test(made) || !/progress: 61/.test(made) || !/> The best time to plant a tree/.test(made)) fail("The Overstory wasn't written as expected: " + made.slice(0, 300));
    const sleepBook = await p.eval(`__audit.read("Resources/Why We Sleep.md") ?? ""`) as string;
    if (!/kindle: B0AUDIT001/.test(sleepBook) || !/status: in-progress/.test(sleepBook)) fail("Why We Sleep wasn't linked: " + sleepBook.slice(0, 300));
    if (await p.eval(`!!__audit.read("Resources/Never Opened.md")`)) fail("A book never opened came in");
    const seen = await p.eval(`__audit.read(".hub/books/highlights.json") ?? ""`) as string;
    if (!/"kindle:B0AUDIT002": \["/.test(seen)) fail("The highlights brought in weren't remembered: " + seen.slice(0, 200));
  } },
  { id: "books-only", name: "Books → Want to read, Kindle & Apple Books only", hash: "#books/want", steps: async ({ p, fail }) => {
    if (!(await p.tapText("Kindle & Apple Books"))) return fail("No Kindle & Apple Books chip");
    await sleep(400);
    const names = await p.eval(`[...document.querySelectorAll(".shelf-title")].map((e) => e.textContent).join("|")`) as string;
    if (/Rome in Seven Sieges/.test(names)) fail("The filter still shows books saved by hand: " + names);
    if (!(await p.eval(`!!document.querySelector(".card.empty")`))) fail("No empty state with the filter on");
  } },
  { id: "books-highlights", name: "Books → Highlights", hash: "#books/highlights" },
  { id: "books-highlights-search", name: "Books → Highlights, searched", hash: "#books/highlights", steps: async ({ p, fail }) => {
    if (!(await p.tap(".books-hl-tools input[type=search]"))) return fail("No search field");
    await p.type("river");
    await sleep(300);
    const n = await p.eval(`document.querySelectorAll(".books-hl-book .hl").length`) as number;
    if (n !== 2) fail(`Searching “river” shows ${n} highlights, not 2`);
  } },
  { id: "books-highlights-jump", name: "Books → Highlights, one opened on its book's page", hash: "#books/highlights", steps: async ({ p, fail }) => {
    if (!(await p.tapText("The river is everywhere at once"))) return fail("No river highlight to tap");
    await sleep(900);
    if (!(await p.eval(`location.hash.startsWith("#doc/")`))) return fail("The book's page didn't open");
    if (!(await p.eval(`!!document.querySelector("li.hl-flash")`))) fail("The highlight isn't marked on the page");
  } },
  { id: "books-kindle", name: "Books, from the Kindle bookmarklet (a preview)", hash: "#books/kindle", steps: async ({ p }) => { await p.eval(`__audit.booksPreview()`); await sleep(600); } },
  { id: "review", name: "Flashcards", hash: "#review", core: true },
  // ── writing (PLAN.md §41) ──
  { id: "writing", name: "Writing: this week (week 4)", hash: "#writing" },
  { id: "writing-seeds", name: "Writing: seeds", hash: "#writing/seeds" },
  { id: "writing-course", name: "Writing: the course", hash: "#writing/course" },
  { id: "writing-pieces", name: "Writing: pieces", hash: "#writing/pieces" },
  { id: "writing-progress", name: "Writing: progress", hash: "#writing/progress" },
  { id: "writing-lesson", name: "A lesson with its bar", hash: doc("Writing/Course/01 Writing is thinking.md") },
  { id: "writing-insight", name: "An insight note's panel (checks open)", hash: doc("Writing/Insights/Rest is a skill you practise.md"), steps: async ({ p }) => {
    await unfold(p); await p.eval(`document.querySelector(".write-check-sum")?.click()`); await sleep(300);
  } },
  { id: "writing-article", name: "An article: stage, goal, Peterson's steps, workbench", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async ({ p }) => {
    await unfold(p); await p.eval(`[...document.querySelectorAll(".write-essay-tools button")].find((b) => b.textContent === "Sentence workbench")?.click()`); await sleep(300);
  } },
  { id: "writing-compare", name: "An article compared with its snapshot", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async ({ p, fail }) => {
    await unfold(p); await p.eval(`[...document.querySelectorAll(".write-essay-tools .menu-pick")].find((b) => b.textContent.startsWith("Compare"))?.click()`); await sleep(300);
    await p.eval(`document.querySelector(".write-essay-tools .menu [role=menuitem], .write-essay-tools .menu button:not(.menu-pick)")?.click()`); await sleep(400);
    if (!(await p.eval(`!!document.querySelector(".write-diff ins, .write-diff del")`))) fail("The comparison shows no changes");
  } },
  { id: "writing-drill", name: "A drill (Cut it) with its measure", hash: ({ today }) => doc(`Writing/Drills/${today} Cut it.md`), steps: async ({ p }) => { await unfold(p); } },
  { id: "writing-mini", name: "A mini essay's tools", hash: doc("Writing/Essays/Walks beat naps.md"), steps: async ({ p }) => { await unfold(p); } },
  { id: "writing-fix", name: "An article's checklist from the coach, ticked", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async ({ p, fail }) => {
    await unfold(p);
    if (!(await p.eval(`(() => { const b = document.querySelector(".write-fix .write-check-row"); b?.click(); return !!b; })()`))) return fail("No checklist from the accepted feedback");
    await sleep(400);
    if (!(await p.eval(`document.querySelector(".write-fix .write-check-row")?.getAttribute("aria-pressed") === "true"`))) fail("The tick didn't stay");
    if (!(await p.eval(`document.body.textContent.includes("Ask whether they're fixed")`))) fail("All ticked, but no way on to the next round");
  } },
  { id: "writing-reverse", name: "An article's reverse outline, reordered", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async ({ p, fail }) => {
    await unfold(p); await p.eval(`[...document.querySelectorAll(".write-essay-tools button")].find((b) => b.textContent === "Reverse outline")?.click()`); await sleep(300);
    const file = () => p.eval<string>(`__audit.read("Writing/Essays/Why rest is hard.md")`);
    const before = await file();
    await p.eval(`document.querySelector(".write-rev [aria-label='Move down']")?.click()`); await sleep(200);
    await p.eval(`document.querySelector(".write-rev")?.scrollIntoView({ block: "center" })`);
    if (!(await p.tapText("Put the draft in this order"))) return fail("No button for the new order");
    await sleep(500);
    const after = await file();
    // (the stamp of when it changed makes the file longer: compare the paragraphs)
    const at = (t: string, x: string) => t.lastIndexOf(x);
    if (before === after || at(after, "Rest is an activity. It asks") > at(after, "Most of us are bad at resting. We")) fail(`The draft isn't in the new order: ${after.slice(-300)}`);
  } },
  { id: "sh-rebuild", name: "Rebuild from memory (the draft hidden behind)", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async (c) => {
    await sheet({ kind: "rebuild", path: "Writing/Essays/Why rest is hard.md" })(c);
    if (!(await c.p.eval(`getComputedStyle(document.querySelector(".note-card-main")).visibility === "hidden"`))) c.fail("The draft shows behind the sheet");
  } },
  { id: "sh-passage", name: "A Franklin drill's passage to pick", hash: ({ today }) => doc(`Writing/Drills/${today} Franklin's imitation.md`), steps: async (c) => {
    await sheet({ kind: "passage", path: `Writing/Drills/${c.today} Franklin's imitation.md` })(c);
  } },
  { id: "writing-franklin", name: "A Franklin drill: pick, hide, write, compare", hash: ({ today }) => doc(`Writing/Drills/${today} Franklin's imitation.md`), steps: async (c) => {
    const { p, fail, today } = c;
    await unfold(p);
    await sheet({ kind: "passage", path: `Writing/Drills/${today} Franklin's imitation.md` })(c);
    if (!(await p.eval(`(() => { const b = document.querySelector(".write-passages button"); b?.click(); return !!b; })()`))) return fail("No highlight to pick");
    await sleep(600);
    if (!(await p.eval(`!!document.querySelector(".write-passage")`))) return fail("The passage doesn't show");
    if (!(await p.tapText("Hide the passage"))) return fail("No Hide the passage");
    await sleep(500);
    if (await p.eval(`!!document.querySelector(".write-passage")`)) fail("The passage still shows after hiding it");
    if (!(await p.tapText("Compare with the original"))) return fail("No Compare");
    await sleep(500);
    if (!(await p.eval(`!!document.querySelector(".write-diff ins, .write-diff del")`))) fail("The comparison shows nothing");
  } },
  { id: "writing-freewrite", name: "A journal day, ten minutes of freewriting running", hash: ({ today }) => doc(`Journal/${today.slice(0, 4)}/${today}.md`), steps: async ({ p, fail }) => {
    if (!(await p.tapText("Freewrite"))) return fail("No Freewrite button");
    await sleep(1300);
    const left = await p.eval<string>(`document.querySelector("[role=timer]")?.textContent ?? ""`);
    if (!/^(10:00|9:5\d)$/.test(left)) fail(`The timer says “${left}”`);
    await p.eval(`document.activeElement?.blur()`); await sleep(400);
  } },
  { id: "writing-folded", name: "An article with its tools folded, as a phone opens it", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async ({ p, fail }) => {
    const [open, top, high] = await p.eval<[boolean, number, number]>(`[document.querySelector(".write-fold-btn")?.getAttribute("aria-expanded") === "true", document.querySelector(".note-card-main .cm-editor, .note-card-main .body-wrap")?.getBoundingClientRect().top ?? 9999, innerHeight]`);
    if (!open && top > high / 2) fail(`The text starts at ${Math.round(top)} px of ${high}`);
  } },
  { id: "writing-reflect", name: "A journal day with the Reflect card", hash: ({ today }) => doc(`Journal/${today.slice(0, 4)}/${today}.md`) },
  { id: "sh-coach", name: "The writing coach: last feedback, self-scores", hash: doc("Writing/Essays/Why rest is hard.md"), steps: async (c) => {
    await c.p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    await sheet({ kind: "coach", path: "Writing/Essays/Why rest is hard.md" })(c);
  } },
  { id: "review-of", name: "Flashcards of one page (a word note)", hash: "#review?of=" + encodeURIComponent("Words/Polish words.md") },
  { id: "words-note", name: "A word note (Polish words)", hash: "#doc/Words/" + encodeURIComponent("Polish words.md") },
  { id: "review-show", name: "Flashcards → Show", hash: "#review", steps: async ({ p, fail }) => { if (!(await p.tapText("Show"))) fail("No Show button on a flashcard"); await sleep(400); } },
  { id: "reminders", name: "Reminders", hash: "#reminders" },
  // the iPhone's More tab and choosing its tabs (src/views/More.tsx, src/state/tabs.ts)
  { id: "more", name: "More", hash: "#more", bottom: true, core: true },
  { id: "more-edit", name: "More: edit tabs", hash: "#more", steps: async ({ p, fail }) => {
    // scrolled to the middle first: at the bottom edge the tab bar is over it
    const tap = async (label: string) => {
      const sel = `button[aria-label="${label}"]`;
      await p.eval(`document.querySelector(${JSON.stringify(sel)})?.scrollIntoView({ block: "center" })`);
      await sleep(150);
      return p.tap(sel);
    };
    if (!(await p.tapText("Edit tabs", ".main"))) return fail("No Edit tabs button");
    await sleep(400);
    if (!(await tap("Remove Library from the tab bar"))) return fail("No way to remove Library");
    await sleep(200);
    if (!(await tap("Add Training to the tab bar"))) return fail("No way to add Training");
    await sleep(200);
    if (!(await tap("Move Training left"))) return fail("No way to move Training");
    await p.eval(`scrollTo(0, 0)`);
    await sleep(400);
    const tabs = await p.eval<string[]>(`[...document.querySelectorAll(".tabbar a")].map((a) => a.getAttribute("href"))`);
    if (tabs.join() !== "#home,#topics,#train,#notes,#more") fail("The tab bar didn't follow: " + tabs.join());
    const full = await p.eval<boolean>(`!!document.querySelector('button[aria-label="Add Habits to the tab bar"]:disabled')`);
    if (!full) fail("With four tabs, adding a fifth isn't refused");
  } },
  { id: "more-chosen", name: "Tabs chosen: Habits with the Inbox", hash: "#habits", on: ["phone"], steps: async ({ p, fail }) => {
    await p.eval(`localStorage.setItem("knowledgePath.tabs", JSON.stringify(["home", "habits", "inbox", "train"]))`);
    await p.eval(`location.reload()`).catch(() => {});
    await sleep(1500);
    const on = await p.eval<string | null>(`document.querySelector('.tabbar a[aria-current="page"]')?.getAttribute("href") ?? null`);
    if (on !== "#habits") fail("Habits, a chosen tab, isn't marked on its page: " + on);
  } },
  { id: "ask", name: "Ask the vault", hash: "#ask" },
  { id: "ask-key", name: "Ask the vault with a key (the question box, Try asking)", hash: "#home", steps: async ({ p, fail }) => {
    await p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit"); location.hash = "#ask"`);
    await sleep(700);
    if (!(await p.eval<boolean>(`!!document.querySelector(".ask-compose textarea")`))) fail("No question box with a key");
  } },

  // ── pages of things ────────────────────────────────────────
  // the note beside the Notes list (PLAN.md §31): the Mac and the iPad in landscape
  { id: "note-beside", name: "A note beside the Notes list", hash: doc("Notes/Meeting notes.md"), on: ["mac", "tablet"], steps: async ({ p, fail }) => {
    const wide = await p.eval<boolean>(`innerWidth >= 1100`);
    const there = await p.eval<boolean>(`!!document.querySelector(".note-col .note-card-main") && !!document.querySelector(".notes-list-col")`);
    if (wide !== there) return fail(wide ? "The note isn't beside the list" : "The note is beside the list on a narrow screen");
    if (!wide) return;
    if (!(await p.eval<boolean>(`document.querySelector(".nlist-row[aria-current]")?.textContent.includes("Meeting notes")`))) fail("The open note's row isn't marked");
    // rows touch: only the line between them, no gap from the card (a gap showed between the open row and the next)
    const gap = await p.eval<number>(`(() => { const li = [...document.querySelectorAll(".nlist-rows > li")]; return li.length < 2 ? 0 : Math.max(...li.slice(1).map((x, i) => x.getBoundingClientRect().top - li[i].getBoundingClientRect().bottom)); })()`);
    if (gap > 0.5) fail(`A ${Math.round(gap)}px gap between the list's rows`);
    // another note from the list: the list stays (same element, same scroll), the note changes
    await p.eval(`document.querySelector(".notes-list-col").dataset.mark = "1"`);
    if (!(await p.tapText("Remind me", ".notes-list-col"))) return fail("No Remind me row in the list");
    await sleep(600);
    if (!(await p.eval<boolean>(`location.hash.includes("Remind")`))) fail("Tapping a row didn't open its note");
    if (!(await p.eval<boolean>(`document.querySelector(".notes-list-col")?.dataset.mark === "1"`))) fail("The list was built again when another note opened");
    if (!(await p.eval<boolean>(`document.querySelector(".note-col h1, .note-col .title-input")?.value === "Remind me" || document.querySelector(".note-col")?.textContent.includes("Check the plan")`))) fail("The note column doesn't show the note tapped");
  } },
  { id: "notes-pane-empty", name: "Notes with no note open (wide)", hash: "#notes", on: ["mac"], steps: async ({ p, fail }) => {
    if (!(await p.eval<boolean>(`!!document.querySelector(".note-col-empty")`))) fail("No \"No note open\" in the third column");
  } },
  { id: "note-list-hidden", name: "A note with the Notes list hidden", hash: doc("Notes/Long note.md"), on: ["mac"], steps: async ({ p, fail }) => {
    // the note's ⋯ menu has Bear's three layouts (lib/panes.ts)
    const layout = async (label: string) => { await p.tap(".note-top .menu > button"); await sleep(300); return p.tapText(label, ".note-top .menu-list"); };
    if (!(await layout("Show the note only"))) return fail("No \"Show the note only\" in the ⋯ menu");
    await sleep(400);
    if (await p.eval<boolean>(`!!document.querySelector(".notes-list-col")`)) fail("The list still shows");
    if (!(await p.eval<boolean>(`!!document.querySelector(".note-col .note-card-main")`))) fail("The note went with the list");
    await layout("Show notes and the note");
    await sleep(400);
    if (!(await p.eval<boolean>(`!!document.querySelector(".notes-list-col")`))) fail("Showing the list didn't bring it back");
    await layout("Show the note only");
    await sleep(400);
  } },
  { id: "note-beside-find", name: "Find on page beside the list finds only in the note", hash: doc("Notes/Long note.md"), on: ["mac"], steps: async ({ p, fail }) => {
    // notes are always in the editor (PLAN.md §32): ⌘F is its find and replace, which searches the note's text only
    await p.waitFor(`document.querySelector(".cm-content")`, 8000);
    await p.key("f", 4);
    await sleep(400);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-search input")`))) return fail("⌘F didn't open the editor's find");
    // words only in another note's row (Meeting notes), never in this one
    await p.type("Recent notes on Home");
    await p.eval(`document.querySelector(".cm-search input").dispatchEvent(new Event("change", { bubbles: true }))`); // the panel takes its query on keyup or change
    await sleep(600);
    const n = await p.eval<number>(`document.querySelectorAll(".cm-searchMatch").length`);
    if (n) fail(`Find found ${n} matches of words that aren't in the note`);
    await p.eval(`document.querySelector(".cm-search input").value = ""; document.querySelector(".cm-search input").dispatchEvent(new Event("input", { bubbles: true }))`);
    await p.type("scrolling"); // near the top: the editor marks matches only in the lines it has drawn
    await p.eval(`document.querySelector(".cm-search input").dispatchEvent(new Event("change", { bubbles: true }))`); // the panel takes its query on keyup or change
    await sleep(600);
    if (!(await p.eval<number>(`document.querySelectorAll(".cm-searchMatch, .cm-searchMatch-selected").length`))) fail("Find didn't find words that are in the note");
  } },
  { id: "note-long-title", name: "A note with a long title: it wraps, all of it on the page", hash: doc("Notes/Awareness is something a system tunes into rather than manufactures through code alone.md"), steps: async ({ p, fail }) => {
    const r = await p.eval<{ tag: string; scroll: number; client: number; h: number; lh: number } | null>(`(() => { const t = document.querySelector(".title-input.display"); if (!t) return null; const cs = getComputedStyle(t);
      return { tag: t.tagName, scroll: t.scrollHeight, client: t.clientHeight, h: t.getBoundingClientRect().height, lh: parseFloat(cs.lineHeight) }; })()`);
    if (!r) return fail("No title on the page");
    if (r.tag !== "TEXTAREA") fail("The title is a one-line " + r.tag.toLowerCase());
    if (r.scroll > r.client + 1) fail(`The title is cut: ${r.scroll}px of text in ${r.client}px`);
    if (r.h < r.lh * 1.9) fail("The long title stays on one line");
  } },
  { id: "note-long", name: "A long note (reading)", hash: doc("Notes/Long note.md"), bottom: true, core: true, steps: async ({ p, fail }) => {
    // on the iPhone the note reads edge to edge: its text 16px in, like the rest of the page (it was 36px in)
    if (!(await p.eval<boolean>(`innerWidth < 768`))) return;
    const inset = await p.eval<number>(`(() => { const c = document.querySelector(".note-card-main"); return c ? c.getBoundingClientRect().left + parseFloat(getComputedStyle(c).paddingLeft) : 0; })()`);
    if (inset > 20) fail(`The note's text starts ${Math.round(inset)}px in from the edge`);
  } },
  { id: "note-he", name: "A Hebrew note", hash: doc("Notes/מחשבות על הרגלים.md") },
  { id: "note-locked", name: "A locked note", hash: doc("Notes/Locked thoughts.md") },
  { id: "note-tags", name: "A pinned note with tags", hash: doc("Notes/Meeting notes.md") },
  { id: "note-remind", name: "A note with a reminder", hash: doc("Notes/Remind me.md") },
  ...(["stats", "contents", "links"] as const).map((tab, i) => ({
    id: `note-info-${tab}`, name: `A note's ⓘ panel: ${["Statistics", "Contents", "Links"][i]}`, hash: doc(tab === "links" ? "Notes/Meeting notes.md" : "Notes/Long note.md"),
    steps: async ({ p, fail }: { p: Page; fail: (m: string) => void }) => {
      await p.tap(".note-top button[aria-label^='Info']"); await sleep(400);
      const sel = ":is(.info-panel, dialog[open]) .info-tabs button";
      if (!(await p.eval<boolean>(`!!document.querySelector("${sel}")`))) return fail("The ⓘ panel didn't open");
      await p.tap(`${sel}:nth-child(${i + 1})`); await sleep(300);
      const ok = await p.eval<boolean>(tab === "stats" ? `!!document.querySelector(".info-tile")` : tab === "contents" ? `document.querySelectorAll(".info-toc button").length > 1` : `!!document.querySelector(".info-links .item-list")`);
      if (!ok) fail(`The ${tab} tab is empty`);
    },
  })),
  { id: "note-format", name: "A note's format bar (a mouse), its heading menu open", hash: doc("Notes/Long note.md"), on: ["mac"], steps: async ({ p, fail }) => {
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".fmt-bar")`))) return fail("No format bar under the note");
    await p.tap(".fmt-bar .fmt-menu > button"); await sleep(300);
    if (!(await p.eval<boolean>(`!!document.querySelector(".fmt-bar .menu-list")`))) fail("The heading menu didn't open");
  } },
  { id: "note-menu", name: "A note's ⋯ menu (its tools, the layouts)", hash: doc("Notes/Meeting notes.md"), steps: async ({ p, fail }) => {
    await p.tap(".note-top .menu > button"); await sleep(400);
    if (!(await p.eval<boolean>(`!!document.querySelector(".note-top .menu-list")`))) return fail("The ⋯ menu didn't open");
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".note-top .menu-list button")].some((b) => /^(Pin|Unpin)$/.test(b.textContent.trim()))`))) fail("No Pin in the ⋯ menu");
  } },
  { id: "note-cards", name: "A note with cards", hash: doc("Notes/Flashcards on sleep.md"), bottom: true },
  { id: "journal-today", name: "Today's journal", hash: ({ today }) => doc(`Journal/${today.slice(0, 4)}/${today}.md`) },
  { id: "link", name: "A saved link (highlights)", hash: doc("Resources/The Body Keeps the Score.md"), bottom: true },
  { id: "link-long", name: "A saved link with a very long title", hash: doc("Resources/An Extremely Long Title For A Saved Article That Goes On And On About The Many Ways Sleep Affects Memory Consolidation.md") },
  { id: "link-he", name: "A Hebrew saved link", hash: doc("Resources/מאמר על שינה ובריאות.md") },
  { id: "link-no-text", name: "A saved link whose page couldn't be read: Save with Claude, Paste", hash: doc("Resources/A page that wouldn't load.md") },
  { id: "sh-ask-link", name: "Ask Claude about a link (nothing saved: Claude opens the page)", hash: doc("Resources/A page that wouldn't load.md"), steps: async ({ p, fail }) => {
    await p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    if (!(await p.tapText("Ask", ".res-head .btn-row"))) return fail("No Ask button on the link");
    await sleep(700);
  } },
  { id: "link-suggestions", name: "A saved link with suggested topics and tags from its summary", hash: doc("Resources/BDNF and exercise.md") },
  { id: "sh-paste-article", name: "Paste a link's article (before paste-saved-toast, which saves one)", hash: doc("Resources/A page that wouldn't load.md"), steps: async ({ p, fail }) => {
    if (!(await p.tapText("Paste it", ".recipe-nudge"))) return fail("No Paste it in the nudge");
    await sleep(700);
  } },
  { id: "paste-saved-toast", name: "An article pasted: the toast offers Summarise and Undo", hash: doc("Resources/A page that wouldn't load.md"), steps: async ({ p, fail }) => {
    if (!(await p.tapText("Paste it", ".recipe-nudge"))) return fail("No Paste it in the nudge");
    await sleep(600);
    await p.eval(`(() => { const ta = document.querySelector("dialog[open] textarea"); const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set; set.call(ta, "Sleep helps memory. ".repeat(40)); ta.dispatchEvent(new Event("input", { bubbles: true })); })()`);
    await sleep(200);
    if (!(await p.tapText("Save the article", "dialog[open]"))) return fail("No Save the article button");
    await sleep(700);
    if (!(await p.eval<boolean>(`!!document.querySelector(".toast") && document.querySelectorAll(".toast button").length === 2`))) fail("No toast with Summarise and Undo");
    // the runner hides toasts before the shot, so check here that both buttons fit on screen, whole
    const off = await p.eval<string>(`[...document.querySelectorAll(".toast button")].map((b) => { const r = b.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || b.scrollWidth > b.clientWidth + 1 ? b.textContent : ""; }).filter(Boolean).join(", ")`);
    if (off) fail(`The toast's buttons don't fit: ${off}`);
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".btn")].some((b) => b.textContent.trim() === "Read here")`))) fail("No Read here after saving");
  } },
  { id: "link-video", name: "A video link", hash: doc("Resources/Huberman Lab - Sleep Toolkit.md") },
  { id: "path", name: "A roadmap", hash: doc("Paths/Sleep roadmap.md"), bottom: true },
  { id: "person", name: "A person", hash: doc("People/Matthew Walker.md"), bottom: true },
  { id: "related", name: "Related: each reason inside its row", hash: doc("Resources/Why We Sleep.md"), steps: async ({ p, fail }) => {
    await sleep(500);
    const ok = await p.eval<string>(`(() => { const n = document.querySelector(".row-note"); if (!n) return "none"; n.closest("li")?.scrollIntoView({ block: "center" }); return n.closest(".item-row") ? "in" : "out"; })()`);
    if (ok !== "in") fail(ok === "none" ? "No Related reasons on the page" : "A Related reason sits outside its row");
    await sleep(300);
  } },
  { id: "person-he", name: "A person (BC, Hebrew)", hash: doc("People/אריסטו.md") },
  { id: "recipe", name: "A recipe", hash: doc("Recipes/Shakshuka.md"), bottom: true, core: true },
  { id: "trips", name: "Trips", hash: "#trips", bottom: true },
  { id: "trip", name: "A trip: the plan", hash: doc("Trips/Lisbon.md"), bottom: true, core: true, steps: async ({ p }) => { await p.tapText("Plan", ".trip-tabs"); await sleep(300); } },
  { id: "trip-now", name: "A trip under way (today marked)", hash: doc("Trips/Rome weekend.md"), bottom: true },
  { id: "trip-map", name: "A trip: the map (a tab, or beside the plan)", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => {
    if (p.device.width < 1280 && !(await p.tapText("Map", ".trip-tabs"))) return fail("No Map tab");
    await sleep(2500);
    // 2 places, 4 stops on days 1–2 and the stay have a location (LX Factory has none)
    if ((await p.eval<number>(`document.querySelectorAll(".map-pin").length`)) !== 7) fail("The map doesn't show the trip's places");
    // the pins are in the page even when the map is 0 px tall (MapLibre's CSS once overrode .map-canvas)
    if ((await p.eval<number>(`document.querySelector(".map-canvas")?.getBoundingClientRect().height ?? 0`)) < 200) fail("The map has no height");
  } },
  { id: "trip-map-day", name: "A trip's map: one day, a marker's card", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => {
    if (p.device.width < 1280) await p.tapText("Map", ".trip-tabs");
    await sleep(2000);
    if (!(await p.tapText("Day 1", ".map-days"))) return fail("No Day 1 chip");
    await sleep(600);
    if ((await p.eval<number>(`document.querySelectorAll(".map-pin").length`)) !== 4) fail("Day 1 should show its 3 stops and the stay");
    await p.eval(`document.querySelector(".map-pin.day")?.click()`);
    await sleep(400);
    if (!(await p.eval<boolean>(`!!document.querySelector(".map-card")`))) fail("A marker's card didn't open");
  } },
  { id: "trip-bookings", name: "A trip: bookings", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => { if (!(await p.tapText("Bookings · 3"))) fail("No Bookings tab"); await sleep(400); } },
  { id: "trip-packing", name: "A trip: packing", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => { if (!(await p.tapText("Packing · 1/3"))) fail("No Packing tab"); await sleep(400); } },
  { id: "trip-tick", name: "A trip: tick a place, then move one to a day", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => {
    await p.eval(`__audit.hideToast()`);
    await p.tapText("Plan", ".trip-tabs");
    await sleep(300);
    await p.eval(`document.querySelector(".trip-day .stop-box")?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    if (!(await p.tap(`.trip-day .stop-box`))) return fail("No box on a stop");
    await sleep(300);
    if (!(await p.eval<string | undefined>(`__audit.read("Trips/Lisbon.md")`))?.includes("- [x] 09:30 [Jerónimos Monastery]")) fail("Ticking didn't write the box");
    await p.eval(`document.querySelector(".trip-pool .menu .icon-btn")?.click()`);
    await sleep(300);
    await p.eval(`[...document.querySelectorAll(".menu-list button")].find((b) => b.textContent.startsWith("To day 3"))?.click()`);
    await sleep(500);
    const t = await p.eval<string | undefined>(`__audit.read("Trips/Lisbon.md")`);
    if (!t?.includes("## Day 3\n- [ ] [Time Out Market]")) fail("Moving a place to day 3 didn't write it there");
    await p.eval(`__audit.hideToast()`);
  } },
  { id: "trip-order", name: "A trip: order a day the shortest way", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => {
    await p.eval(`__audit.hideToast()`);
    await p.tapText("Plan", ".trip-tabs");
    await sleep(300);
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".trip-day .leg-far")].some((e) => /km|m ·/.test(e.textContent))`))) fail("A leg doesn't say how far it is");
    if (!(await p.eval<boolean>(`!!document.querySelector('.trip-day .leg-go[href^="https://www.google.com/maps/dir/"]')`))) fail("A leg has no Directions link");
    await p.eval(`document.querySelector(".trip-day .card-head .menu .icon-btn")?.click()`);
    await sleep(300);
    if (!(await p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".menu-list button")].find((x) => x.textContent.startsWith("Order the day")); b?.click(); return !!b; })()`))) return fail("No Order the day in day 1's menu");
    await sleep(500);
    const t = await p.eval<string | undefined>(`__audit.read("Trips/Lisbon.md")`);
    // Jerónimos keeps its place (09:30); Pastéis de Belém is next door, the tower further
    if (!/Jerónimos[^\n]*\n(?:  [^\n]*\n)*- \[ \] \[Pastéis de Belém\][^\n]*\n- \[ \] \[Belém Tower\]/.test(t ?? "")) fail("Day 1 wasn't ordered Jerónimos, Pastéis, Tower");
    if (!t?.includes("[Belém Tower](geo:38.6916,-9.2160) tag:see\n  - 🚋 tram 15E")) fail("The tower's leg didn't move with it");
  } },
  { id: "sh-booking", name: "A booking with a reminder", hash: doc("Trips/Lisbon.md"), steps: async ({ p, fail }) => {
    if (!(await p.tapText("Bookings · 3"))) return fail("No Bookings tab");
    await sleep(300);
    if (!(await p.eval<boolean>(`[...document.querySelectorAll(".booking-alert")].some((e) => e.textContent.includes("The evening before"))`))) fail("The flight's reminder isn't on its row");
    if (!(await p.tap(".booking-open"))) return fail("No booking to open");
    await sleep(600);
    if ((await p.eval<string>(`[...document.querySelectorAll("dialog[open] select")].map((s) => s.value).join()`)) !== "eve") fail("The sheet doesn't show the reminder");
  } },
  { id: "sh-legs", name: "Claude's How do I get there? for a day", hash: doc("Trips/Lisbon.md"), steps: async ({ p }) => {
    await p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    await p.eval(`__audit.sheet(${JSON.stringify({ kind: "legs", path: "Trips/Lisbon.md", day: 1 })})`);
    await sleep(700);
  } },
  { id: "recipe-he", name: "A Hebrew recipe", hash: doc("Recipes/עוגת שוקולד.md") },
  { id: "habit", name: "A habit", hash: doc("Habits/Meditation.md"), bottom: true },
  { id: "habit-fast", name: "A running fast", hash: doc("Habits/Fast.md") },

  // ── flows ───────────────────────────────────────────────────
  { id: "edit-note", name: "Editing a note (keyboard up on the iPhone)", hash: doc("Notes/Long note.md"), steps: editNote, core: true },
  { id: "edit-put-back", name: "An earlier version put back, and typed on", hash: doc("Notes/Meeting notes.md"), steps: async ({ p, fail }) => {
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The note didn't open in the editor");
    await sleep(400);
    const file = () => p.eval<string>(`__audit.read("Notes/Meeting notes.md")`), end = () => p.eval(`(() => { const s = getSelection(); s.selectAllChildren(document.querySelector(".cm-content")); s.collapseToEnd(); })()`);
    const shown = () => p.eval<string>(`[...document.querySelectorAll(".cm-line")].map((l) => l.textContent).join(" ")`);
    await p.eval(`document.querySelector(".cm-content").focus()`);
    await end(); await sleep(150);
    await p.type(" Kept."); await sleep(500);
    const good = await file();
    if (!good.includes("Kept.")) return fail("The typing didn't reach the note");
    await p.type(" A slip"); await sleep(500);
    await p.eval(`__audit.putBack("Notes/Meeting notes.md", ${JSON.stringify(good)})`); await sleep(500);
    if (/A slip/.test(await shown())) fail("The version put back doesn't show in the editor");
    await end(); await sleep(150);
    await p.type("!"); await sleep(500);
    const now = await file();
    if (/A slip/.test(now) || !/Kept\.!/.test(now)) fail("The next key undid the version put back: " + now.slice(-60));
  } },
  { id: "edit-live", name: "Live preview while editing", hash: doc("Notes/Live preview.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The note didn't open in the editor");
    await sleep(300);
    const last = `[...document.querySelectorAll(".cm-line")].find((l) => l.textContent === "The last line.")`;
    await p.eval(`scrollTo(0, document.documentElement.scrollHeight)`); // the editor draws only the lines near the screen
    await sleep(400);
    const at = await p.eval<[number, number] | null>(`(() => { const l = ${last}; if (!l) return null; l.scrollIntoView({ block: "center" }); const r = l.getBoundingClientRect(); return [r.left + 40, r.top + r.height / 2]; })()`);
    if (!at) return fail("The note's last line isn't in the editor");
    await p.tapAt(at[0], at[1]);
    await sleep(400);
    const raw = await p.eval<string>(`[...document.querySelectorAll(".cm-line")].slice(0, 4).map((l) => l.textContent).join("\\n")`);
    if (/\*\*|\[\[|==|^# /m.test(raw)) fail("Markdown's marks still show off the cursor's line: " + raw.slice(0, 120));
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-task")`))) fail("No task box in live preview");
    const before = await p.eval<string>(`document.querySelector(".cm-lp-task:not(.done)")?.getAttribute("aria-checked") || ""`);
    if (before !== "false") fail("No unticked box to tick");
    const box = await p.eval<[number, number] | null>(`(() => { const b = document.querySelector(".cm-lp-task:not(.done)"); if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (box) { await sleep(200); await p.tapAt(box[0], box[1]); }
    await sleep(300);
    const done = await p.eval<number>(`document.querySelectorAll(".cm-lp-task.done").length`);
    if (done !== 2) fail(`Tapping the box didn't tick it (${done} ticked)`);
    const raw2 = await p.eval<string>(`[...document.querySelectorAll(".cm-line")].slice(0, 4).map((l) => l.textContent).join("\\n")`);
    if (/\*\*|\[\[|==/.test(raw2)) fail("After ticking, the marks show again: " + raw2.slice(0, 120));
    await p.eval(`document.querySelector(".cm-line")?.scrollIntoView({ block: "start" })`);
    await sleep(300);
  } },
  { id: "edit-link", name: "Live preview: a link's pencil opens Edit Link; Show preview makes it a card", hash: doc("Notes/Live preview.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-lp-linkedit")`, 8000))) return fail("No pencil after the web link");
    if (!(await p.eval<boolean>(`document.querySelector(".cm-lp-card .cm-lp-card-h")?.textContent === "Lifespan.io"`))) fail("The preview card doesn't name the saved link's site");
    const cards = await p.eval<number>(`document.querySelectorAll(".cm-lp-card").length`);
    const at = await p.eval<[number, number] | null>(`(() => { const b = [...document.querySelectorAll(".cm-lp-linkedit")].find((e) => !e.closest(".cm-lp-card")); if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!at) return fail("No pencil on a plain link");
    await sleep(200);
    await p.tapAt(at[0], at[1]);
    await sleep(400);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-linkpop")`))) return fail("The pencil didn't open Edit Link");
    const vals = await p.eval<string[]>(`[...document.querySelectorAll(".cm-lp-linkpop .text-input")].map((i) => i.value)`);
    if (vals[0] !== "link" || vals[1] !== "https://example.com") fail("Edit Link shows " + JSON.stringify(vals));
    await p.eval(`document.querySelector(".cm-lp-linkpop input[type=checkbox]").click()`);
    await p.tapText("Done", ".cm-lp-linkpop");
    await sleep(500);
    if (await p.eval<boolean>(`!!document.querySelector(".cm-lp-linkpop")`)) fail("Done didn't close Edit Link");
    await p.eval(`document.activeElement?.blur?.()`);
    await sleep(400);
    const after = await p.eval<number>(`document.querySelectorAll(".cm-lp-card").length`);
    if (after !== cards + 1) fail(`Show preview didn't make the link a card (${cards} → ${after})`);
    await p.eval(`document.querySelector(".cm-lp-card")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    // and back: the card's pencil, Show preview off, Done (so the screens after this one find the note as it was)
    const pen = await p.eval<[number, number] | null>(`(() => { const b = document.querySelector(".cm-lp-card .cm-lp-linkedit"); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!pen) return fail("The card has no pencil");
    await p.tapAt(pen[0], pen[1]);
    await sleep(400);
    if (!(await p.eval<boolean>(`document.querySelector(".cm-lp-linkpop input[type=checkbox]")?.checked === true`))) return fail("Edit Link on a card doesn't say Show preview");
    await p.eval(`document.querySelector(".cm-lp-linkpop input[type=checkbox]").click()`);
    await p.tapText("Done", ".cm-lp-linkpop");
    await sleep(400);
    await p.eval(`document.activeElement?.blur?.()`);
    await sleep(400);
    const back = await p.eval<number>(`document.querySelectorAll(".cm-lp-card").length`);
    if (back !== cards) fail(`Turning Show preview off didn't make the card a link again (${back} cards)`);
  } },
  { id: "edit-link-pop", name: "Live preview: Edit Link open", hash: doc("Notes/Live preview.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-lp-linkedit")`, 8000))) return fail("No pencil after the web link");
    const at = await p.eval<[number, number] | null>(`(() => { const b = [...document.querySelectorAll(".cm-lp-linkedit")].find((e) => !e.closest(".cm-lp-card")); if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!at) return fail("No pencil on a plain link");
    await sleep(200);
    await p.tapAt(at[0], at[1]);
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-linkpop")`))) fail("The pencil didn't open Edit Link");
  } },
  { id: "edit-live-heading", name: "Live preview: a heading's level menu", hash: doc("Notes/Live preview.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The note didn't open in the editor");
    await sleep(300);
    const h = `[...document.querySelectorAll(".cm-line")].find((l) => l.textContent.endsWith("Lists"))`;
    const at = await p.eval<[number, number] | null>(`(() => { const l = ${h}; if (!l) return null; l.scrollIntoView({ block: "center" }); const r = l.getBoundingClientRect(); return [r.left + 12, r.top + r.height / 2]; })()`);
    if (!at) return fail("No “Lists” heading in the editor");
    await p.tapAt(at[0], at[1]);
    await sleep(400);
    if (/##/.test(await p.eval<string>(`${h}?.textContent ?? ""`))) fail("The heading's #s show on the cursor's line");
    const badge = await p.eval<[number, number] | null>(`(() => { const b = ${h}?.querySelector(".cm-lp-hbadge"); if (!b || getComputedStyle(b).opacity !== "1") return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!badge) return fail("No level badge beside the heading the cursor is on");
    if (badge[0] < 0) fail("The level badge is off the screen's edge");
    await p.tapAt(badge[0], badge[1]);
    await sleep(300);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-hmenu")`))) return fail("Tapping the badge didn't open the level menu");
    const bullets = await p.eval<number>(`document.querySelectorAll(".cm-lp-bullet").length`);
    if (bullets < 3) fail(`Only ${bullets} bullets drawn`);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-tag")`))) fail("The #tag isn't a pill");
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-lp-missing")`))) fail("A link to a note not written yet isn't dimmed");
  } },
  { id: "edit-fold", name: "Folding in the editor: ## Cards starts folded, a heading folds and stays folded", hash: doc("Notes/Flashcards on sleep.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The note didn't open in the editor");
    await sleep(500);
    if (!(await p.eval<boolean>(`!!document.querySelector(".cm-fold-ph")`))) fail("## Cards isn't folded at first");
    if (await p.eval<boolean>(`[...document.querySelectorAll(".cm-line")].some((l) => l.textContent.includes("half-life"))`)) fail("The folded cards still show");
    await p.eval(`location.hash = ${JSON.stringify(doc("Notes/Live preview.md"))}`);
    if (!(await p.waitFor(`[...document.querySelectorAll(".cm-line")].some((l) => l.textContent.endsWith("Lists"))`, 8000))) return fail("The Live preview note didn't open");
    await sleep(400);
    const lists = `[...document.querySelectorAll(".cm-line")].find((l) => l.textContent.endsWith("Lists"))`;
    const at = await p.eval<[number, number] | null>(`(() => { const l = ${lists}; l.scrollIntoView({ block: "center" }); const r = l.getBoundingClientRect(); return [r.left + 30, r.top + r.height / 2]; })()`);
    await p.tapAt(at![0], at![1]);
    await sleep(300);
    const chev = await p.eval<[number, number] | null>(`(() => { const b = ${lists}?.querySelector(".cm-fold-chev"); if (!b || getComputedStyle(b).opacity === "0") return null; const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!chev) return fail("No chevron on the heading the cursor is on");
    await p.tapAt(chev[0], chev[1]);
    await sleep(300);
    if (await p.eval<boolean>(`[...document.querySelectorAll(".cm-line")].some((l) => l.textContent === "one")`)) return fail("Tapping the chevron didn't fold the section");
    await p.eval(`location.hash = "#notes"`);
    await sleep(600);
    await p.eval(`location.hash = ${JSON.stringify(doc("Notes/Live preview.md"))}`);
    await p.waitFor(`document.querySelector(".cm-fold-ph")`, 8000);
    await sleep(400);
    if (await p.eval<boolean>(`[...document.querySelectorAll(".cm-line")].some((l) => l.textContent === "one")`)) fail("The fold wasn't kept when the note opened again");
    await p.eval(`${lists}?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    const ph = await p.eval<boolean>(`(() => { const b = document.querySelector(".cm-fold-ph"); return !!b && b.getBoundingClientRect().width > 0; })()`);
    if (!ph) fail("No … where the section is folded");
  } },
  { id: "edit-explain", name: "Selecting text in the editor offers Claude", hash: doc("Notes/Long note.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-content")`, 8000))) return fail("The note didn't open in the editor");
    await sleep(400);
    const ok = await p.eval<boolean>(`(() => {
      const l = [...document.querySelectorAll(".cm-line")].find((x) => x.textContent.startsWith("A long note"));
      const t = l && document.createTreeWalker(l, NodeFilter.SHOW_TEXT).nextNode();
      if (!t) return false;
      document.querySelector(".cm-content").focus();
      getSelection().setBaseAndExtent(t, 2, t, 11);
      return true;
    })()`);
    if (!ok) return fail("No text to select in the editor");
    await sleep(700);
    if (!(await p.waitFor(`document.querySelector(".text-actions button")`, 2000))) fail("Selecting text in the editor doesn't offer Claude");
  } },
  { id: "edit-sink", name: "Ticking a box in the editor sinks it", hash: doc("Notes/Long note.md"), steps: async (c) => {
    const { p, fail } = c;
    if (!(await p.waitFor(`document.querySelector(".cm-lp-task")`, 8000))) return fail("No boxes in the editor");
    await sleep(300);
    const box = await p.eval<[number, number] | null>(`(() => { const l = [...document.querySelectorAll(".cm-line")].find((x) => x.textContent === "Try a cooler room"); const b = l?.querySelector(".cm-lp-task"); if (!b) return null; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!box) return fail("No “Try a cooler room” box");
    await p.tapAt(box[0], box[1]);
    await sleep(500);
    const order = await p.eval<string[]>(`[...document.querySelectorAll(".cm-line")].map((l) => l.textContent).filter((t) => ["Try a cooler room", "No coffee after 14:00", "Morning walk"].includes(t))`);
    if (order.join("|") !== "No coffee after 14:00|Try a cooler room|Morning walk") fail("The ticked box didn't sink: " + order.join(" · "));
  } },
  { id: "edit-note-scrolled", name: "Editing, scrolled down", hash: doc("Notes/Long note.md"), steps: async (c) => { await editNote(c); await c.p.eval(`(document.querySelector(".cm-scroller")?.scrollHeight > innerHeight ? document.querySelector(".cm-scroller") : document.scrollingElement).scrollBy(0, 900)`); await sleep(800); } },
  { id: "select-library", name: "Library, two selected", hash: "#library", steps: selectTwo, bottom: true },
  { id: "select-inbox", name: "Inbox, two selected", hash: "#inbox", steps: selectTwo, bottom: true },
  { id: "select-feed", name: "Feed, two selected", hash: "#inbox/feed", steps: selectTwo, bottom: true, hub: true },
  { id: "select-notes", name: "Notes, two selected", hash: "#notes", steps: selectTwo, bottom: true },
  { id: "aa", name: "The Aa panel", hash: doc("Notes/Long note.md"), steps: async ({ p, fail }) => { if (!(await p.tap(".main .aa-btn, .topbar .aa-btn, .aa-btn"))) fail("No Aa button"); await sleep(500); } },
  { id: "listen-read", name: "Reading aloud, scrolled", hash: doc("Notes/Long note.md"), steps: async (c) => { await startListen(c); await sleep(400); if (!(await c.p.eval<boolean>(`!!document.querySelector(".cm-listen")`))) c.fail("The paragraph being read isn't marked in the editor"); await c.p.eval(`scrollTo(0, 1400)`); await dockFree(c); } },
  { id: "listen-edit", name: "Reading aloud while editing", hash: doc("Notes/Long note.md"), steps: async (c) => { await startListen(c); await editNote(c); if (c.p.device.touch && c.p.device.width < 768) { await c.p.setViewport(c.p.device.height); await sleep(900); } await dockFree(c); } },
  { id: "aa-google", name: "The Aa panel with Google voices on", hash: doc("Notes/Long note.md"), steps: async ({ p, fail }) => {
    await p.eval(`(() => { localStorage.setItem("knowledgePath.googleKey", "AIzaAudit"); localStorage.setItem("knowledgePath.google", JSON.stringify({ on: true, voice: {} }));
      dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.googleKey", newValue: "AIzaAudit" })); dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.google" })); })()`);
    if (!(await p.tap(".main .aa-btn, .topbar .aa-btn, .aa-btn"))) fail("No Aa button");
    await sleep(800);
    const text = await p.eval<string>(`document.querySelector(".read-panel")?.textContent ?? ""`);
    if (!text.includes("Leda · Chirp 3 HD") || !text.includes("Achernar · Chirp 3 HD")) fail("The Google voices aren't in the Aa panel");
  } },
  { id: "sh-settings-voices-key", name: "Settings → Google with a key: a voice per language, translation", hash: "#home", steps: async ({ p, fail }) => {
    await p.eval(`(() => { localStorage.setItem("knowledgePath.googleKey", "AIzaAudit"); localStorage.setItem("knowledgePath.google", JSON.stringify({ on: true, voice: {} }));
      dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.googleKey", newValue: "AIzaAudit" })); dispatchEvent(new StorageEvent("storage", { key: "knowledgePath.google" })); })()`);
    await sheet({ kind: "data", section: "voices" })({ p } as Ctx);
    await sleep(600);
    const text = await p.eval<string>(`document.querySelector(".voice-picks")?.textContent ?? ""`);
    if (!text.includes("Leda · Chirp 3 HD") || !text.includes("Achernar · Chirp 3 HD")) fail("The voice pickers aren't in Settings → Voices");
    if ((await p.eval<number>(`document.querySelectorAll(".voice-picks .voice-row .icon-btn").length`)) !== 2) fail("A voice has no sample button");
    if (!(await p.tapText("Test", "#translate-title + *, [aria-labelledby=translate-title]"))) return fail("No Test for translation");
    await sleep(700);
    if (!(await p.eval<string>(`document.querySelector("[aria-labelledby=translate-title] [role=status]")?.textContent ?? ""`)).includes("ספרייה")) fail("Translation's Test didn't show a translation");
  } },
  { id: "aa-tap-out", name: "Tap outside the Aa panel", hash: "#library", steps: tapOut(".aa-btn", ".read-panel") },
  { id: "menu-tap-out", name: "Tap outside a ••• menu", hash: "#topics/Longevity", steps: tapOut(".main .menu > button", ".menu-list") },
  { id: "feed-entry", name: "Feed, an entry opened", hash: "#inbox/feed", hub: true, steps: async ({ p }) => { await p.tap(".main article, .main .entry-card, .main .card"); await sleep(500); } },
  { id: "sidebar-slim", name: "Sidebar narrowed (⌘\\)", hash: "#library", on: ["mac"], steps: async ({ p }) => { await p.key("\\", 4); await sleep(500); } },
  { id: "cmd-k", name: "⌘K opens search", hash: "#home", on: ["mac"], steps: async ({ p, fail }) => { await p.key("k", 4); await sleep(600); if (!(await isOpen(p))) fail("⌘K didn't open search"); await p.type("sleep"); await sleep(700); } },
  { id: "escape", name: "Esc closes the + sheet", hash: "#home", on: ["mac"], steps: async ({ p, fail }) => { await p.key("n"); await sleep(600); if (!(await isOpen(p))) fail("n didn't open the + sheet"); await p.key("Escape"); await sleep(600); if (await isOpen(p)) fail("Escape didn't close the + sheet"); } },

  // ── sheets ─────────────────────────────────────────────────
  { id: "sh-capture", name: "+ sheet", hash: "#home", steps: sheet({ kind: "capture", init: {} }), core: true },
  { id: "sh-capture-note", name: "+ sheet, Note", hash: "#home", steps: async (c) => { await sheet({ kind: "capture", init: {} })(c); if (!(await c.p.tapText("Note", "dialog[open]"))) c.fail("No Note choice in the + sheet"); await sleep(400); } },
  // nothing typed in a sheet is lost by closing it (PLAN.md §55)
  { id: "sh-capture-typed", name: "+ sheet with a note typed (Cancel and Save)", hash: "#home", core: true, steps: typedNote("Why the second movement works better slower") },
  { id: "sh-capture-long", name: "A long note without a title is kept whole", hash: "#home", steps: async (c) => {
    const line = "Everything I thought on the train about why the second movement works better slower, and what that says about the rest of it 🎼 שורה";
    await typedNote(line)(c);
    if (!(await c.p.tapText("Save", "dialog[open] .card-head"))) c.fail("No Save in the sheet's head");
    await sleep(700);
    if (await isOpen(c.p)) c.fail("Save didn't close the sheet");
    await c.p.tapText("Open", ".toast"); await sleep(900);
    if (!(await c.p.eval<boolean>(`document.querySelector(".main").innerText.includes(${JSON.stringify(line)})`))) c.fail("The note's first line isn't whole");
  } },
  { id: "sh-capture-ask", name: "Esc asks before a typed note goes", hash: "#home", steps: async (c) => {
    await typedNote("Not saved yet")(c);
    await c.p.key("Escape"); await sleep(600);
    const at = await c.p.eval<string>(`[...document.querySelectorAll("dialog[open]")].map((d) => d.innerText).join(" ")`);
    if (!/Discard your changes/.test(at)) c.fail("Esc closed the sheet, or didn't ask");
  } },
  { id: "sh-capture-kept", name: "+ sheet, what was typed before the app was closed", hash: "#home", steps: async (c) => {
    await typedNote("Written on the bus")(c);
    await c.p.eval(`location.reload()`).catch(() => {}); await sleep(1500);
    await c.p.waitFor("window.__audit"); await sleep(1200);
    if (!(await c.p.eval<boolean>(`/isn't saved yet/.test(document.querySelector(".toast")?.innerText ?? "")`))) c.fail("Nothing says that something waits");
    await sheet({ kind: "capture", init: {} })(c);
    if ((await c.p.eval(`document.querySelector("dialog[open] textarea")?.value`)) !== "Written on the bus") c.fail("The text didn't come back");
    if ((await c.p.eval(`document.querySelector("dialog[open] textarea")?.selectionStart`)) !== 18) c.fail("The cursor isn't after the text");
  } },
  { id: "sh-search", name: "Search, typed", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("sleep"); await sleep(800); } },
  { id: "sh-search-he", name: "Search, Hebrew", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("שינה"); await sleep(800); } },
  { id: "sh-search-empty", name: "Search, nothing typed (journal, what's going on, recents)", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await sleep(600); } },
  { id: "sh-search-make", name: "Search, “buy …” (things to make)", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("buy milk, eggs and bread"); await sleep(800); } },
  { id: "search-run", name: "Search, ↩ on “buy …” adds to the shopping list", hash: "#home", on: ["mac"], steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("buy oat milk, 2 lemons"); await sleep(600); await c.p.key("Enter"); await sleep(700);
    const list = await c.p.eval<string | undefined>(`__audit.read("Shopping list.md")`);
    if (!list?.includes("oat milk") || !list.includes("2 lemons")) c.fail("The items aren't on the shopping list");
  } },
  { id: "sh-search-word", name: "Search, “def …” (a word to look up)", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("def gato pt"); await sleep(800); } },
  { id: "word-view", name: "A word looked up (Wiktionary)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("def gato pt"); await sleep(600); await c.p.key("Enter"); await sleep(900);
    const n = await c.p.eval<number>(`document.querySelectorAll(".word-sense").length`);
    if (!n) c.fail("No meanings shown");
  } },
  { id: "word-handover", name: "A word handed over by the launcher (⌘K opens on it)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search", word: { word: "gato", langs: ["pt", "es", "en"] } })(c); await sleep(900);
    const n = await c.p.eval<number>(`document.querySelectorAll(".word-view .word-sense").length`);
    if (!n) c.fail("⌘K didn't open on the word");
  } },
  { id: "word-translate", name: "“tr … to …”: a hint, Claude not asked", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("tr gato to greek"); await sleep(600); await c.p.key("Enter"); await sleep(900);
    const r = await c.p.eval<{ hint: boolean; busy: boolean }>(`({ hint: !!document.querySelector(".word-hint"), busy: /Asking Claude/.test(document.querySelector(".word-head")?.textContent ?? "") })`);
    if (!r.hint) c.fail("No hint to ask Claude");
    if (r.busy) c.fail("Claude was asked without a tap");
  } },
  { id: "word-form", name: "A word that's a form of another", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("def kota"); await sleep(600); await c.p.key("Enter"); await sleep(900);
    const t = await c.p.eval<string>(`document.querySelector(".word-sense")?.textContent ?? ""`);
    if (!t.includes("Look up kot")) c.fail("The form-of link isn't there");
  } },
  { id: "word-saved", name: "A word saved as a card", hash: "#home", on: ["mac"], steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("def gato pt"); await sleep(600); await c.p.key("Enter"); await sleep(900);
    await c.p.key("Enter"); await sleep(700);
    const note = await c.p.eval<string | undefined>(`__audit.read("Words/Portuguese words.md")`);
    if (!note?.includes("gato (Portuguese, noun)::cat")) c.fail("The card isn't in Words/Portuguese words.md");
    await c.p.key("Tab"); await sleep(400);
  } },
  { id: "sh-search-calc", name: "Search, a sum (the answer row)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("15% of 340 + 12*3"); await sleep(700);
    const t = await c.p.eval<string>(`document.querySelector(".search-dlg")?.textContent ?? ""`);
    if (!t.includes("87")) c.fail("No answer of 87");
  } },
  { id: "sh-search-money", name: "Search, a currency (rates mocked)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("100 usd in ils"); await sleep(1200);
    const t = await c.p.eval<string>(`document.querySelector(".search-dlg")?.textContent ?? ""`);
    if (!t.includes("₪368")) c.fail("No ₪368 answer for 100 USD");
  } },
  { id: "sh-search-unit", name: "Search, a unit", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("2 cups flour in g"); await sleep(700); } },
  { id: "sh-search-time", name: "Search, a time zone", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("3pm new york in tokyo"); await sleep(700); } },
  { id: "sh-search-layout", name: "Search, typed in the wrong layout", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("ahbv"); await sleep(800);
    const t = await c.p.eval<string>(`document.querySelector(".search-dlg")?.textContent ?? ""`);
    if (!t.includes("שינה")) c.fail("No row offering שינה for ahbv");
  } },
  { id: "sh-search-clip", name: "Search, “clip” (Claude on the clipboard)", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("clip"); await sleep(700); } },
  { id: "expense-locked", name: "Quick expense, Finance locked (the PIN in place)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("spent 45 coffee"); await sleep(600); await c.p.key("Enter"); await sleep(1500);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".expense-view input[type=password], .expense-view input[inputmode=numeric]")`))) c.fail("No PIN field in the expense view");
  } },
  { id: "expense-view", name: "Quick expense, Finance open", hash: "#home", finance: true, steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("spent 45 coffee"); await sleep(600); await c.p.key("Enter"); await sleep(1500);
    if (!(await c.p.eval<number>(`document.querySelectorAll(".expense-view .chip").length`))) c.fail("No category chips");
    if (!(await c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".expense-foot button")].find((x) => x.textContent === "Add"); return !!b && b.getBoundingClientRect().height > 0; })()`))) c.fail("No Add button to tap");
  } },
  { id: "expense-added", name: "Quick expense, added", hash: "#home", on: ["mac"], finance: true, steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("spent 45 coffee"); await sleep(600); await c.p.key("Enter"); await sleep(1500);
    await c.p.key("Enter"); await sleep(900);
    const n = await c.p.eval<number>(`__audit.financeTxns("coffee")`);
    if (n < 1) c.fail("The expense isn't in Finance");
  } },
  { id: "search-preview", name: "Search with the preview pane (Mac)", hash: "#home", on: ["mac"], steps: async (c) => {
    await sheet({ kind: "search" })(c); await c.p.type("sleep"); await sleep(900);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".search-dlg .launch-preview")`))) c.fail("No preview pane at the Mac's width");
  } },
  { id: "scratchpad", name: "The Scratchpad note", hash: "#doc/Scratchpad.md" },
  { id: "sh-search-web", name: "Search, a site's keyword", hash: "#home", steps: async (c) => { await sheet({ kind: "search" })(c); await c.p.type("yt stoicism lecture"); await sleep(800); } },
  { id: "sh-settings", name: "Vault & settings", hash: "#home", steps: sheet({ kind: "data" }), core: true },
  { id: "sh-settings-books-pdfs", name: "Settings → Books, the PDF books collection", hash: "#home", steps: async (c) => {
    await sheet({ kind: "data", section: "books" })(c);
    if (!(await c.p.eval(`(() => { const e = document.querySelector(".books-pdfs"); e?.scrollIntoView({ block: "center" }); return !!e; })()`))) c.fail("No PDF books field");
    await sleep(300);
  } },
  { id: "sh-settings-books-preview", name: "Settings → Books, a Kindle sync to bring in", hash: "#home", steps: async (c) => { await c.p.eval(`__audit.booksPreview()`); await sheet({ kind: "data", section: "books" })(c); } },
  ...["vault", "claude", "voices", "reminders", "books", "appearance", "home", "search", "more"].map((s): Screen => ({ id: `sh-settings-${s}`, name: `Settings → ${s}`, hash: "#home", steps: sheet({ kind: "data", section: s }) })),
  { id: "sh-settings-hub-signin", name: "Settings → Vault & sync, the sync service to sign in to (PLAN.md §43)", hash: "#home", steps: async (c) => {
    await sheet({ kind: "data", section: "vault" })(c);
    await sleep(600);
    if (!(await c.p.eval<boolean>(`/Sign in with the code/.test(document.querySelector("#hub-title")?.closest("section")?.innerText ?? "")`))) c.fail("No sign-in in the Sync service section");
  } },
  { id: "home-backup", name: "Home, no backup made yet", hash: "#home", hub: true, steps: async ({ p, fail }) => {
    if (!/no backup of the vault yet/.test(await p.eval<string>(`document.querySelector(".backup-nudge")?.innerText ?? ""`))) fail("Home doesn't ask for a backup");
  } },
  { id: "home-backup-open", name: "Home's Back up, opened at Backup", hash: "#home", hub: true, steps: async ({ p, fail }) => {
    if (!(await p.tapText("Back up", ".backup-nudge"))) return fail("No Back up button on Home");
    await sleep(900);
    const [top, half] = await p.eval<[number, number]>(`[document.getElementById("backup-title")?.getBoundingClientRect().top ?? -1, innerHeight / 2]`);
    if (top < 0 || top > half) fail(`Settings didn't open at Backup (${Math.round(top)}px down)`);
  } },
  { id: "home-backup-later", name: "Home's backup reminder put off with Later", hash: "#home", hub: true, steps: async ({ p, fail }) => {
    if (!(await p.tapText("Later", ".backup-nudge"))) return fail("No Later button on Home");
    await sleep(400);
    if (await p.eval(`!!document.querySelector(".backup-nudge")`)) fail("Later didn't put the reminder away");
  } },
  { id: "sh-settings-hub-move", name: "Settings → Vault & sync, signed in: use the vault here, devices, passkeys", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.hub({ url: "https://hub-sync.knowledge-hub-worker-ia.workers.dev", session: "audit", id: "s1", name: "Mac" })`);
    await sheet({ kind: "data", section: "vault" })(c);
    await sleep(800);
    const text = await c.p.eval<string>(`document.querySelector("#hub-title")?.closest("section")?.innerText ?? ""`);
    if (!/Use it on this device/.test(text)) c.fail("No Use it on this device");
    if (!/iPhone/.test(text)) c.fail("The devices aren't listed");
  } },
  ...(["choose", "code", "roll-back"] as const).map((what): Screen => ({ id: `sh-settings-hub-${what}`, name: { choose: "A code for another device: what it's for", code: "A code for Piano Path", "roll-back": "Roll the whole vault back" }[what], hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.hub({ url: "https://hub-sync.knowledge-hub-worker-ia.workers.dev", session: "audit", id: "s1", name: "Mac" })`);
    await sheet({ kind: "data", section: "vault" })(c);
    await sleep(800);
    const press = (t: string) => c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll("dialog[open] button")].find((x) => x.textContent.trim() === ${JSON.stringify(t)}); b?.click(); return !!b; })()`);
    if (!(await press(what === "roll-back" ? "Roll the whole vault back…" : "Add a device with a code"))) return c.fail("No button for it");
    await sleep(300);
    if (what === "code") { if (!(await press("Piano Path"))) return c.fail("No Piano Path to choose"); await sleep(500); }
    // filled in, so its button is on (the time and the code are made up; nothing is sent)
    if (what === "roll-back") await c.p.eval(`for (const [i, v] of [[0, "2026-12-20T10:00"], [1, "XXXX"]]) { const el = document.querySelectorAll("dialog[open] .sub-form input")[i]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); }`);
    await c.p.eval(`document.querySelector("dialog[open] .sub-form")?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    const text = await c.p.eval<string>(`document.querySelector("dialog[open] .sub-form")?.innerText ?? ""`);
    if (!{ choose: /never the vault/, code: /open Piano Path[^]*K7XQ2-9MPRT/, "roll-back": /stay as they are/ }[what].test(text)) c.fail(`It says: ${text}`);
  } })),
  { id: "sh-topic", name: "New topic", hash: "#topics", steps: sheet({ kind: "topic" }) },
  { id: "sh-topic-edit", name: "Edit a topic", hash: "#topics/Longevity", steps: sheet({ kind: "topic", id: "Longevity" }) },
  { id: "sh-habit", name: "Edit a habit", hash: "#habits", steps: sheet({ kind: "habit", path: "Habits/Read.md" }) },
  { id: "sh-topic-icons", name: "Edit a topic, its icons open (PLAN.md §39)", hash: "#topics/Longevity", steps: async (c) => {
    await sheet({ kind: "topic", id: "Longevity" })(c);
    if (!(await c.p.tap("dialog[open] .icon-choose"))) c.fail("no icon button");
    await sleep(300);
    if (!(await c.p.eval(`!!document.querySelector("dialog[open] .icon-grid [aria-checked=true][aria-label=dna]")`))) c.fail("Longevity's 🧬 isn't the dna icon");
  } },
  { id: "sh-habit-icons", name: "Edit a habit, its icons open", hash: "#habits", steps: async (c) => {
    await sheet({ kind: "habit", path: "Habits/Meditation.md" })(c);
    if (!(await c.p.tap("dialog[open] .icon-choose"))) c.fail("no icon button");
    await sleep(300);
    if (!(await c.p.eval(`!!document.querySelector("dialog[open] .icon-grid [aria-checked=true][aria-label=lotus]")`))) c.fail("Meditation's 🧘 isn't the lotus icon");
  } },
  { id: "sh-shortcuts", name: "Shortcuts", hash: "#home", steps: sheet({ kind: "shortcuts" }) },
  { id: "sh-settings-claude-models", name: "Settings → Claude, the models open", hash: "#home", steps: async (c) => {
    await sheet({ kind: "data", section: "claude" })(c);
    if (!(await c.p.tapText("Choose the model for each feature", "dialog[open]"))) c.fail("No models disclosure");
    await sleep(400);
    if (!(await c.p.eval<boolean>(`document.querySelectorAll("dialog[open] .claude-model-row select").length >= 15`))) c.fail("The model rows aren't shown");
  } },
  { id: "sh-shortcuts-search", name: "Shortcuts, at what to type in Search", hash: "#home", steps: async (c) => {
    await sheet({ kind: "shortcuts", section: "search" })(c);
    const first = await c.p.eval<string>(`document.querySelector("dialog[open] .dlg-section h3")?.id ?? ""`);
    if (first !== "k-typed") c.fail("The Shortcuts sheet didn't open at what to type in Search");
  } },
  // pictures in notes (PLAN.md §44)
  { id: "epub-page", name: "An EPUB added: its book page with the cover", hash: "#home", steps: async (c) => {
    const page = await c.p.eval<string>(`__audit.epub().then((p) => { location.hash = "#doc/" + p.split("/").map(encodeURIComponent).join("/"); return p; })`);
    if (!/^Resources\/A Small Book of Walks\.md$/.test(page ?? "")) return c.fail(`Unexpected page: ${page}`);
    await sleep(1200);
    const text = await c.p.eval<string>(`document.querySelector(".res-head")?.textContent ?? ""`);
    if (!text.includes("Ada Rowan")) c.fail("The author didn't come from the EPUB");
    if (!/EPUB · \d+ KB · on this device/.test(text)) c.fail("No EPUB status line");
    if (!(await c.p.eval<number>(`document.querySelector("img.res-image")?.naturalWidth ?? 0`))) c.fail("The cover isn't shown");
    const fm = await c.p.eval<string>(`__audit.read(${JSON.stringify("Resources/A Small Book of Walks.md")})`);
    if (fm && !/type: book/.test(fm)) c.fail("The page isn't a book");
  } },
  { id: "epub-read", name: "An EPUB in the reader: pages, turning by key and by tapping the edge", hash: "#home", steps: async (c) => {
    await openEpub(c);
    const foot = () => c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    const f1 = await foot();
    const m = /Page 1 of (\d+)/.exec(f1);
    if (!m || Number(m[1]) < 2) return c.fail(`Expected a chapter of several pages: “${f1}”`);
    if (!(await c.p.eval<boolean>(`(document.querySelector(".epub-text")?.textContent ?? "").includes("The path leaves the village")`))) c.fail("The chapter's text isn't there");
    if (await c.p.eval<boolean>(`getComputedStyle(document.querySelector(".epub-text p")).color === "rgb(255, 0, 0)"`)) c.fail("The book's own CSS was used");
    await c.p.key("ArrowRight"); await sleep(300);
    if (!/Page 2 of/.test(await foot())) c.fail("→ didn't turn the page");
    const r = await c.p.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector(".epub-view").getBoundingClientRect(); return { x: r.right - 20, y: r.top + r.height / 2 }; })()`);
    await c.p.tapAt(r.x, r.y); await sleep(300);
    if (!/Page 3 of/.test(await foot())) c.fail("A tap on the right edge didn't turn the page");
    const shown = await c.p.eval<string>(`(() => { const b = document.querySelector(".epub-text").getBoundingClientRect(); const w = document.createTreeWalker(document.querySelector(".epub-text"), NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const rg = document.createRange(); rg.selectNodeContents(n); const q = rg.getClientRects()[0]; if (q && q.left >= b.left - 1 && q.right <= b.right + 1 && n.data.trim()) return n.data.slice(0, 30); } return ""; })()`);
    if (!shown) c.fail("Nothing readable on the page after turning");
  } },
  { id: "epub-place", name: "An EPUB opened and closed keeps its place; a page turned moves it", hash: "#home", steps: async (c) => {
    const place = () => c.p.eval<string>(`Object.values(JSON.parse(__audit.read(".hub/books/places.json") || "{}")).map((x) => x.chapter + ":" + x.char + "@" + x.at).join()`);
    const page = await c.p.eval<string>(`__audit.epub()`);
    const open = async () => { await c.p.eval(`__audit.sheet({ kind: "epub", path: ${JSON.stringify(page)} })`); await sleep(1200); };
    const shut = async () => { await c.p.tap(`.epub-dlg [aria-label="Close the book"]`); await sleep(500); };
    await open(); await c.p.key("ArrowRight"); await sleep(300); await shut();
    const first = await place();
    if (!first) return c.fail("Turning a page didn't keep the place");
    // more than once: a picture in the chapter that came while the book was opening left it a page early, one time in five
    for (let i = 0; i < 4; i++) {
      await open();
      const at = await c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
      await shut();
      if (!/Page 2 of/.test(at)) { c.fail(`The book didn't open where it was left (page 2) but at ${at}`); break; }
    }
    if ((await place()) !== first) c.fail("Opening the book gave its place a new time: it would win over a later one from another device");
    await open(); await c.p.key("ArrowRight"); await sleep(300); await shut();
    if ((await place()) === first) c.fail("Turning a page after that didn't move the place");
    // a new text size: the word I was at stays on the page
    const char = Number(/:(\d+)@/.exec(await place())?.[1]);
    const shown = () => c.p.eval<boolean>(`(() => { const b = document.querySelector(".epub-text"), box = b.getBoundingClientRect(), w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      let n = ${char};
      for (let t = w.nextNode(); t; t = w.nextNode()) { if (n < t.length) { const r = document.createRange(); r.setStart(t, n); r.setEnd(t, n + 1); const q = r.getClientRects()[0]; return !!q && q.left > box.left - 2 && q.left < box.right; } n -= t.length; }
      return false; })()`);
    await open();
    await c.p.tap(".epub-bar .aa-btn"); await sleep(300);
    for (let i = 0; i < 4; i++) { await c.p.tap('.read-panel [aria-label="Larger text"]'); await sleep(200); }
    if (!(await shown())) c.fail("With larger text the page isn't the one with the word I was at");
    for (let i = 0; i < 4; i++) { await c.p.tap('.read-panel [aria-label="Smaller text"]'); await sleep(200); }
    if (!(await shown())) c.fail("Back at the first text size the page isn't the one with the word I was at");
    await c.p.tap(".epub-bar .aa-btn"); await sleep(300);
  } },
  { id: "epub-link", name: "An EPUB: a footnote link opens the note in a pop-up by it", hash: "#home", steps: async (c) => {
    await openEpub(c);
    await toFootnote(c);
    if (!(await c.p.tap('.epub-text a[data-href*="notes"]'))) return c.fail("No footnote link");
    await sleep(500);
    const pop = await c.p.eval<string>(`document.querySelector(".epub-note")?.textContent ?? ""`);
    if (!pop.includes("older than the village")) return c.fail(`The footnote didn't open in a pop-up: “${pop.slice(0, 80)}”`);
    if (!(await c.p.eval<boolean>(`(document.querySelector(".epub-text")?.textContent ?? "").includes("The path leaves the village")`))) c.fail("The page left the chapter behind the pop-up");
    if (!(await c.p.eval<boolean>(`(() => { const r = document.querySelector(".epub-note").getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; })()`))) c.fail("The pop-up runs off the screen");
  } },
  { id: "epub-note-go", name: "An EPUB: a footnote's Go to the note, then Back", hash: "#home", steps: async (c) => {
    await openEpub(c);
    await toFootnote(c);
    if (!(await c.p.tap('.epub-text a[data-href*="notes"]'))) return c.fail("No footnote link");
    await sleep(500);
    if (!(await c.p.tapText("Go to the note", ".epub-note"))) return c.fail("No Go to the note in the pop-up");
    await sleep(500);
    if (!(await c.p.eval<boolean>(`(document.querySelector(".epub-text")?.textContent ?? "").includes("Some say a monastery")`))) c.fail("Go to the note didn't go to the notes");
    if (!(await c.p.tapText("Back", ".epub-bar"))) return c.fail("No Back button after following a link");
    await sleep(500);
    if (!(await c.p.eval<boolean>(`(document.querySelector(".epub-text")?.textContent ?? "").includes("The path leaves the village")`))) c.fail("Back didn't return to the chapter");
  } },
  { id: "epub-note-close", name: "An EPUB: a tap beside the footnote's pop-up closes it without turning the page", hash: "#home", steps: async (c) => {
    await openEpub(c);
    await toFootnote(c);
    const before = await c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    if (!(await c.p.tap('.epub-text a[data-href*="notes"]'))) return c.fail("No footnote link");
    await sleep(400);
    const r = await c.p.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector(".epub-view").getBoundingClientRect(); const n = document.querySelector(".epub-note").getBoundingClientRect(); return { x: r.right - 16, y: n.top > r.top + 80 ? r.top + 40 : r.bottom - 40 }; })()`);
    await c.p.tapAt(r.x, r.y);
    await sleep(500);
    if (await c.p.eval<boolean>(`!!document.querySelector(".epub-note")`)) c.fail("The pop-up stayed open after a tap beside it");
    if ((await c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`)) !== before) c.fail("The tap that closed the pop-up also turned the page");
  } },
  { id: "epub-search", name: "An EPUB: searching inside the book, the matches by chapter", hash: "#home", steps: async (c) => {
    await openEpub(c);
    if (!(await c.p.tap('.epub-bar [aria-label="Search in this book"]'))) return c.fail("No Search button in the reader's bar");
    await sleep(300);
    await c.p.type("the walls");
    await sleep(900);
    const status = await c.p.eval<string>(`document.querySelector(".epub-search-status")?.textContent ?? ""`);
    if (!/^\d+ matches$/.test(status)) return c.fail(`No matches listed: “${status}”`);
    const groups = await c.p.eval<string[]>(`[...document.querySelectorAll(".epub-search-group h3")].map((h) => h.textContent)`);
    if (groups.join("|") !== "The Ridge|Walls|Going Slowly|Notes") c.fail(`The matches aren't by chapter: ${groups.join(", ")}`);
  } },
  { id: "epub-search-go", name: "An EPUB: a search match chosen, marked on its page, then the next one", hash: "#home", steps: async (c) => {
    await openEpub(c);
    await c.p.key("f", 4); // ⌘F
    await sleep(300);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".epub-search")`)) && !(await c.p.tap('.epub-bar [aria-label="Search in this book"]'))) return c.fail("No search panel");
    await sleep(300);
    await c.p.type("the walls");
    await sleep(900);
    // the first match in Walls
    if (!(await c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".epub-search-group")].find((g) => g.querySelector("h3").textContent === "Walls")?.querySelector("button"); b?.click(); return !!b; })()`))) return c.fail("No match in Walls");
    await sleep(700);
    if (await c.p.eval<boolean>(`!!document.querySelector(".epub-search")`)) c.fail("The panel stayed open over the page");
    if ((await c.p.eval<string>(`document.querySelector(".epub-bar .cook-title")?.textContent ?? ""`)) !== "Walls") c.fail("The match didn't open its chapter");
    if (!(await c.p.eval<boolean>(`!!CSS.highlights?.get("kp-epub-find")`))) c.fail("The match isn't marked");
    const onPage = await c.p.eval<boolean>(`(() => { const h = CSS.highlights?.get("kp-epub-find"); if (!h) return false; const r = [...h][0].getBoundingClientRect(); const b = document.querySelector(".epub-text").getBoundingClientRect(); return r.width > 0 && r.left >= b.left - 1 && r.right <= b.right + 1; })()`);
    if (!onPage) c.fail("The marked match isn't on the page shown");
    const foot = await c.p.eval<string>(`document.querySelector(".epub-find")?.textContent ?? ""`);
    if (!/^\d+ of \d+/.test(foot)) c.fail(`The footer doesn't step through the matches: “${foot}”`);
    if (!(await c.p.tap('.epub-find [aria-label="The next match"]'))) return c.fail("No next match button");
    await sleep(500);
    const foot2 = await c.p.eval<string>(`document.querySelector(".epub-find")?.textContent ?? ""`);
    if (foot2 === foot) c.fail("The next match button didn't move on");
  } },
  { id: "epub-toc", name: "An EPUB's contents, and going to a chapter", hash: "#home", steps: async (c) => {
    await openEpub(c);
    if (!(await c.p.tap('.epub-bar [aria-label="Contents"]'))) return c.fail("No Contents button");
    await sleep(300);
    if (!(await c.p.tapText("Walls", ".epub-toc"))) return c.fail("Walls isn't in the contents");
    await sleep(500);
    const t = await c.p.eval<string>(`document.querySelector(".epub-bar .cook-title")?.textContent ?? ""`);
    if (t !== "Walls") c.fail(`Expected the chapter Walls, got “${t}”`);
    if (!(await c.p.tap('.epub-bar [aria-label="Contents"]'))) return;
    await sleep(300);
  } },
  { id: "epub-highlight", name: "An EPUB: a passage highlighted, marked, and opened again from the book's page", hash: "#home", steps: async (c) => {
    const page = await c.p.eval<string>(`__audit.epub().then((p) => { __audit.sheet({ kind: "epub", path: p }); return p; })`);
    await sleep(1500);
    // select the start of the second paragraph, as a long press or a drag would
    await c.p.eval(`(() => { const p = document.querySelectorAll(".epub-text p")[1]; const t = p.firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, 35); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); })()`);
    await sleep(400);
    if (!(await c.p.tapText("Highlight", ".pdf-hl-btn"))) return c.fail("No Highlight button for a selection");
    await sleep(500);
    const body = await c.p.eval<string>(`__audit.read(${JSON.stringify(page)}) ?? ""`);
    if (!body.includes("> Walking slowly is a skill. At first")) c.fail(`The highlight isn't on the book's page: ${body.slice(body.indexOf("## Highlights"), body.indexOf("## Highlights") + 200)}`);
    if (!/\[\[EPUBs\/A Small Book of Walks( \d+)?\.epub#chapter=1\|The Ridge\]\]/.test(body)) c.fail("The highlight's comment isn't the chapter link");
    if (!(await c.p.eval<boolean>(`!!CSS.highlights?.get("kp-epub")`))) c.fail("The highlight isn't marked in the reader");
    await c.p.key("Escape"); await sleep(400);
    await c.p.eval(`location.hash = "#doc/" + ${JSON.stringify(page)}.split("/").map(encodeURIComponent).join("/")`);
    await sleep(800);
    await c.p.eval(`document.querySelector(".hl-chapter")?.scrollIntoView({ block: "center" })`); await sleep(300);
    if (!(await c.p.tap(".hl-chapter"))) return c.fail("No chapter button by the highlight");
    await sleep(1500);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".epub-dlg[open]")`))) c.fail(`The chapter button didn't open the book (${await c.p.eval<string>(`location.hash + " " + document.querySelectorAll("dialog[open]").length`)})`);
  } },
  { id: "epub-word", name: "An EPUB: one word selected opens the word drawer (Google + Wiktionary)", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await openEpub(c);
    await selectWord(c.p, "skill");
    const text = await c.p.eval<string>(`document.querySelector(".word-drawer")?.textContent ?? ""`);
    if (!text) return c.fail("No word drawer for one word");
    if (!text.includes("מיומנות")) c.fail(`No translation in the drawer: ${text.slice(0, 200)}`);
    if (!text.includes("Capacity to do something well")) c.fail("No Wiktionary definition in the drawer");
    if (await c.p.eval<boolean>(`!!document.querySelector(".epub-dlg .pdf-hl-btn")`)) c.fail("The Highlight/Claude buttons show with the drawer");
    if (await c.p.eval<boolean>(`[...document.querySelectorAll(".word-drawer .btn")].some((b) => b.textContent.includes("In this sentence"))`)) c.fail("In this sentence shows without a Claude key");
    if (!(await c.p.eval<boolean>(`(document.querySelector(".word-drawer .wd-wiki-row")?.textContent ?? "").includes("Skill")`))) c.fail("No Wikipedia line under Wiktionary's definition");
    if (await c.p.eval<boolean>(`!!document.querySelector(".word-drawer .wd-wiki")`)) c.fail("Wikipedia opened for a word Wiktionary has");
  } },
  // a real double-click and a drag: the click that ends them must not close the drawer they opened; the next one does
  { id: "epub-word-dblclick", name: "An EPUB: a double-clicked word's drawer stays open until a click on the page", hash: "#home", on: ["mac"], steps: async (c) => {
    await googleKeyOn(c.p);
    await openEpub(c);
    const at = await c.p.eval<{ l: number; r: number; y: number }>(`(() => { const t = document.querySelectorAll(".epub-text p")[1].firstChild; const i = t.data.indexOf("skill");
      const g = document.createRange(); g.setStart(t, i); g.setEnd(t, i + 5); const b = g.getBoundingClientRect(); return { l: b.left, r: b.right, y: b.top + b.height / 2 }; })()`);
    const mouse = (type: string, x: number, clickCount: number) => c.p.send("Input.dispatchMouseEvent", { type, x, y: at.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount });
    const open = () => c.p.eval<boolean>(`document.querySelector(".word-drawer .wd-word")?.textContent === "skill"`);
    const x = (at.l + at.r) / 2;
    const double = async () => { for (const n of [1, 2]) { await mouse("mousePressed", x, n); await sleep(90); await mouse("mouseReleased", x, n); await sleep(60); } await sleep(1200); };
    await double();
    if (!(await open())) c.fail("The drawer a double-click opened closed by itself");
    const text = () => c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    const before = await text();
    const v = await c.p.eval<[number, number]>(`(() => { const r = document.querySelector(".epub-view").getBoundingClientRect(); return [r.right - 20, r.top + 60]; })()`);
    await c.p.tapAt(v[0], v[1]); await sleep(900);
    if (await c.p.eval<boolean>(`!!document.querySelector(".word-drawer")`)) c.fail("A click on the page didn't close the drawer");
    if ((await text()) !== before) c.fail("The click that closed the drawer turned the page too");
    await mouse("mousePressed", at.l + 1, 1);
    for (let i = 1; i <= 6; i++) { await mouse("mouseMoved", at.l + 1 + ((at.r - at.l - 1) * i) / 6, 1); await sleep(30); }
    await sleep(100); await mouse("mouseReleased", at.r, 1); await sleep(1200);
    if (!(await open())) c.fail("The drawer opened by dragging over a word closed by itself");
  } },
  { id: "epub-word-wiki", name: "An EPUB: a word Wiktionary doesn't have shows Wikipedia's summary in the drawer", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await openEpub(c);
    await selectIn(c.p, ".epub-text p", "cairn");
    const text = await c.p.eval<string>(`document.querySelector(".word-drawer .wd-wiki")?.textContent ?? ""`);
    if (!text.includes("A cairn is a human-made pile of stones")) return c.fail(`No Wikipedia summary in the drawer: “${text.slice(0, 120)}”`);
    if (!(await c.p.eval<boolean>(`[...document.querySelectorAll(".word-drawer .wd-wiki a")].some((a) => a.href === "https://en.wikipedia.org/wiki/Cairn")`))) c.fail("No link to the Wikipedia article");
  } },
  { id: "epub-word-claude", name: "The word drawer: In this sentence (Claude, on the tap)", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await c.p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    await openEpub(c);
    await selectWord(c.p, "skill");
    if (await c.p.eval<boolean>(`!!document.querySelector(".wd-claude")`)) c.fail("Claude was asked before the tap");
    if (!(await c.p.tapText("In this sentence", ".word-drawer"))) return c.fail("No In this sentence button");
    await sleep(1200);
    const t = await c.p.eval<string>(`document.querySelector(".wd-claude")?.textContent ?? ""`);
    if (!t.includes("Hebrew: מיומנות")) c.fail(`Claude's answer isn't in the drawer: ${t.slice(0, 200)}`);
  } },
  { id: "epub-word-save", name: "The word drawer: Save as a card", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await openEpub(c);
    await selectWord(c.p, "skill");
    if (!(await c.p.tapText("Save as a card", ".word-drawer"))) return c.fail("No Save as a card button");
    await sleep(600);
    const note = await c.p.eval<string>(`__audit.read("Words/English words.md") ?? ""`);
    if (!/skill \(English, noun\)::/.test(note) || !note.includes("מיומנות")) c.fail(`The card isn't in English words: ${note.slice(-200)}`);
  } },
  { id: "epub-word-nokey", name: "The word drawer without a Google key: the definition, and where to add one", hash: "#home", steps: async (c) => {
    await openEpub(c);
    await selectWord(c.p, "skill");
    const text = await c.p.eval<string>(`document.querySelector(".word-drawer")?.textContent ?? ""`);
    if (!text.includes("Google Cloud key")) c.fail("The drawer doesn't say where to add a key");
    if (!text.includes("Capacity to do something well")) c.fail("No Wiktionary definition without a key");
  } },
  { id: "article-word", name: "A saved article in Read here: one word opens the word drawer, with In this sentence", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await c.p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    const r = await c.p.eval<{ article: string }>(`__audit.reading()`);
    await c.p.eval(`location.hash = "#doc/" + ${JSON.stringify(r.article)}.split("/").map(encodeURIComponent).join("/")`);
    await sleep(800);
    if (!(await c.p.tapText("Read here"))) return c.fail("No Read here on the article");
    await sleep(600);
    await selectIn(c.p, ".reader-text p", "skill");
    const text = await c.p.eval<string>(`document.querySelector(".word-drawer")?.textContent ?? ""`);
    if (!text.includes("מיומנות") || !text.includes("Capacity to do something well")) c.fail(`The drawer is missing the translation or the meaning: ${text.slice(0, 200)}`);
    if (!text.includes("In this sentence")) c.fail("No In this sentence on an ordinary article");
    if (await c.p.eval<boolean>(`!!document.querySelector(".hl-float")`)) c.fail("The Highlight/Claude buttons show with the drawer");
    if (!(await c.p.tapText("Highlight", ".word-drawer"))) return c.fail("No Highlight in the drawer");
    await sleep(500);
    if (!(await c.p.eval<string>(`__audit.read(${JSON.stringify(r.article)}) ?? ""`)).includes("> skill")) c.fail("Highlight in the drawer didn't keep the word");
  } },
  { id: "chapter-word", name: "A chapter from rsarchive.org: the word drawer without Claude", hash: "#home", steps: async (c) => {
    await googleKeyOn(c.p);
    await c.p.eval(`window.__audit.secret("knowledgePath.claudeKey", "sk-ant-audit")`);
    const r = await c.p.eval<{ chapter: string }>(`__audit.reading()`);
    await c.p.eval(`location.hash = "#doc/" + ${JSON.stringify(r.chapter)}.split("/").map(encodeURIComponent).join("/")`);
    await sleep(900);
    await selectIn(c.p, ".chapter-text p, .main p", "skill");
    const text = await c.p.eval<string>(`document.querySelector(".word-drawer")?.textContent ?? ""`);
    if (!text.includes("מיומנות")) return c.fail(`No word drawer on the chapter: ${text.slice(0, 200)}`);
    if (text.includes("In this sentence")) c.fail("Claude is offered on rsarchive.org text");
  } },
  { id: "rsarchive-link", name: "A link to rsarchive.org: Make the EPUB", hash: "#home", hub: true, steps: async (c) => { await rsarchive(c, 997); } },
  { id: "rsarchive-epub", name: "Its EPUB being made", hash: "#home", hub: true, steps: async (c) => {
    await rsarchive(c, 997, "chapter 12 of 31");
  } },
  { id: "rsarchive-epub-failed", name: "Its EPUB couldn't be made", hash: "#home", hub: true, steps: async (c) => {
    await rsarchive(c, 996, "Couldn't make the EPUB");
  } },
  { id: "rsarchive-epub-ready", name: "Home offers an EPUB that's ready", hash: "#home", hub: true, steps: async (c) => {
    if (!(await rsarchive(c, 998, "is ready"))) return;
    await sleep(3500); // its file is fetched at the next look
    await c.p.eval(`location.hash = "#home"`);
    await sleep(700);
    if (!(await c.p.eval<boolean>(`[...document.querySelectorAll(".epub-offers button")].some((b) => b.textContent.includes("Save EPUB") && !b.disabled)`))) c.fail("Home doesn't offer to save the EPUB");
  } },
  { id: "epub-rtl", name: "A Hebrew EPUB: right to left, ← turns forward", hash: "#home", steps: async (c) => {
    await openEpub(c, true);
    if ((await c.p.eval<string>(`document.querySelector(".epub-text")?.getAttribute("dir") ?? ""`)) !== "rtl") c.fail("The Hebrew book isn't right to left");
    const f = () => c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    if (/Page \d+ of \d+/.test(await f())) { await c.p.key("ArrowLeft"); await sleep(300); if (!/Page 2 of/.test(await f())) c.fail("← didn't turn forward in a right-to-left book"); }
  } },
  { id: "epub-curl", name: "An EPUB's page curling over under a finger", hash: "#home", core: true, on: ["phone", "tablet"], steps: async (c) => {
    await openEpub(c);
    await swipe(c, ".epub-view", [0.9, 0.75], [0.35, 0.6], true);
    if (!(await curling(c))) c.fail("The page doesn't follow the finger");
  } },
  { id: "epub-curl-back", name: "An EPUB's page before coming back under a finger", hash: "#home", on: ["phone", "tablet"], steps: async (c) => {
    await openEpub(c);
    await c.p.key("ArrowRight"); await sleep(1100);
    await swipe(c, ".epub-view", [0.15, 0.7], [0.65, 0.66], true);
    if (!(await curling(c))) c.fail("The page before doesn't follow the finger");
  } },
  { id: "epub-curl-turn", name: "An EPUB: a swipe turns the page, one taken back doesn't, and the curl can be turned off", hash: "#home", steps: async (c) => {
    await openEpub(c);
    const foot = () => c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    const page = async () => Number(/Page (\d+) of/.exec(await foot())?.[1]);
    // the copy that turns shows what the page shows
    const words = (sel: string) => `(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return "none"; const box = b.getBoundingClientRect(); const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) if (q.left >= box.left - 1 && q.right <= box.right + 1) return n.data.slice(0, 40) + Math.round(q.top); } return ""; })()`;
    const live = await c.p.eval<string>(words(".epub-view > .epub-text"));
    await c.p.key("ArrowRight"); await sleep(120);
    if (!(await curling(c))) return c.fail("→ turned the page without the curl");
    const flat = await c.p.eval<string>(words('.curl-page[data-role="flat"] .epub-text'));
    if (flat !== live) c.fail(`The page that turns isn't the one that was shown: “${flat}”, not “${live}”`);
    await sleep(900);
    if (await curling(c)) c.fail("The curl didn't end");
    if ((await page()) !== 2) c.fail("→ didn't turn the page");
    // pressed again before the curl is over: both turns count (a chapter is three pages on the Mac, so never past the third)
    await c.p.key("ArrowLeft"); await sleep(1000);
    await c.p.key("ArrowRight"); await sleep(60); await c.p.key("ArrowRight"); await sleep(1100);
    if ((await page()) !== 3) c.fail(`Two quick presses went to ${await foot()}, not page 3`);
    if (c.p.device.touch) {
      await swipe(c, ".epub-view", [0.2, 0.5], [0.7, 0.5]); await sleep(900);
      if ((await page()) !== 2) c.fail("A swipe back didn't go to the page before");
      const r = await c.p.eval<{ x: number; y: number; w: number }>(`(() => { const r = document.querySelector(".epub-view").getBoundingClientRect(); return { x: r.left, y: r.top + 200, w: r.width }; })()`);
      const x = (k: number): [number, number] => [Math.round(r.x + r.w * k), Math.round(r.y)];
      await c.p.drag([x(0.85), x(0.75), x(0.65), x(0.55), x(0.5), x(0.55), x(0.65), x(0.75), x(0.84)]); await sleep(900);
      if ((await page()) !== 2) c.fail("A swipe taken back turned the page");
      await swipe(c, ".epub-view", [0.85, 0.5], [0.4, 0.5]); await sleep(900);
      if ((await page()) !== 3) c.fail("A swipe didn't turn the page");
    }
    await c.p.tap(".epub-bar .aa-btn"); await sleep(300);
    if (!(await c.p.tapText("None", ".read-panel"))) return c.fail("No Page turn choice in the Aa panel");
    await sleep(200); await c.p.tap(".epub-bar .aa-btn"); await sleep(300);
    const before = await page();
    await c.p.key("ArrowLeft"); await sleep(80);
    if (await curling(c)) c.fail("The page curled with Page turn at None");
    if ((await page()) !== before - 1) c.fail("With Page turn at None ← didn't turn the page");
  } },
  { id: "epub-curl-chapter", name: "An EPUB: the curl over a chapter's end and back", hash: "#home", steps: async (c) => {
    await openEpub(c);
    const title = () => c.p.eval<string>(`document.querySelector(".epub-bar .cook-title")?.textContent ?? ""`);
    const foot = () => c.p.eval<string>(`document.querySelector(".epub-foot")?.textContent ?? ""`);
    for (let i = 0; i < 20 && !/Page (\d+) of \1 /.test(await foot()); i++) { await c.p.key("ArrowRight"); await sleep(120); }
    await sleep(1100);
    await c.p.key("ArrowRight"); await sleep(100);
    if (!(await curling(c))) c.fail("No curl from one chapter to the next");
    await sleep(1000);
    if ((await title()) !== "Walls") return c.fail(`After the chapter's last page comes ${await title()}`);
    await c.p.key("ArrowLeft"); await sleep(100);
    if (!(await curling(c))) c.fail("No curl back to the chapter before");
    await sleep(1000);
    if ((await title()) !== "The Ridge" || !/Page (\d+) of \1 /.test(await foot())) c.fail(`Back went to ${await title()}, ${await foot()}`);
  } },
  { id: "epub-curl-rtl", name: "A Hebrew EPUB's page curling over from the left", hash: "#home", on: ["phone"], steps: async (c) => {
    await openEpub(c, true);
    await swipe(c, ".epub-view", [0.12, 0.7], [0.6, 0.62], true);
    if (!(await curling(c))) c.fail("The page doesn't follow the finger");
  } },
  { id: "pdf-pages", name: "A PDF page by page", hash: "#home", core: true, steps: async (c) => {
    await openPdf(c);
    const foot = () => c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`);
    if ((await foot()) !== "1 of 8") return c.fail(`Expected the first page: “${await foot()}”`);
    await c.p.key("ArrowRight"); await sleep(120);
    if (!(await curling(c))) c.fail("→ turned the page without the curl");
    await sleep(1300);
    const two = c.p.device.width >= 900;
    if ((await foot()) !== (two ? "2–3 of 8" : "2 of 8")) c.fail(`→ went to “${await foot()}”`);
    if (await c.p.eval<boolean>(`[...document.querySelectorAll(".pdf-page-wrap")].some((p) => getComputedStyle(p).visibility === "visible" && !p.querySelector("canvas"))`)) c.fail("The page shown isn't drawn");
    if (await c.p.eval<number>(`document.querySelector(".curl-stage").childElementCount`)) c.fail("The copies are still there after the turn");
    const r = await c.p.eval<{ x: number; y: number }>(`(() => { const r = document.querySelector(".pdf-view").getBoundingClientRect(); return { x: r.right - 20, y: r.top + r.height / 2 }; })()`);
    await c.p.tapAt(r.x, r.y); await sleep(1300);
    if ((await foot()) !== (two ? "4–5 of 8" : "3 of 8")) c.fail(`A tap on the right edge went to “${await foot()}”`);
  } },
  { id: "pdf-curl", name: "A PDF's page curling over under a finger", hash: "#home", core: true, on: ["phone", "tablet"], steps: async (c) => {
    await openPdf(c);
    await c.p.key("ArrowRight"); await sleep(1300);
    await swipe(c, ".pdf-view", [0.9, 0.7], [0.35, 0.58], true);
    if (!(await curling(c))) c.fail("The page doesn't follow the finger");
  } },
  { id: "pdf-curl-back", name: "A PDF's page before coming back under a finger", hash: "#home", on: ["phone", "tablet"], steps: async (c) => {
    await openPdf(c);
    await c.p.key("ArrowRight"); await sleep(1300); await c.p.key("ArrowRight"); await sleep(1300);
    await swipe(c, ".pdf-view", [0.12, 0.3], [0.6, 0.4], true);
    if (!(await curling(c))) c.fail("The page before doesn't follow the finger");
  } },
  { id: "pdf-highlight", name: "A PDF page by page: a passage highlighted, the mark on the page as it turns, and a word's drawer closed by a tap", hash: "#home", steps: async (c) => {
    await openPdf(c);
    await c.p.key("ArrowRight"); await sleep(1400);
    const pick = (line: string, from: number, to: number) => c.p.eval(`(() => { const t = [...document.querySelectorAll('[data-page="2"] .textLayer span')].find((s) => s.textContent.startsWith(${JSON.stringify(line)})).firstChild; const r = document.createRange(); r.setStart(t, ${from}); r.setEnd(t, ${to}); const s = getSelection(); s.removeAllRanges(); s.addRange(r); document.dispatchEvent(new Event("selectionchange")); })()`);
    await pick("their backs to it", 0, 35); await sleep(400);
    if (!(await c.p.tapText("Highlight", ".pdf-hl-btn"))) return c.fail("No Highlight button for a selection");
    await sleep(900);
    if (!(await c.p.eval<boolean>(`!!document.querySelector('[data-page="2"] mark.pdf-hl')`))) return c.fail("The highlight isn't marked on the page");
    await c.p.key("ArrowRight"); await sleep(120);
    if (!(await c.p.eval<boolean>(`!!document.querySelector('.curl-page[data-role="flat"] mark.pdf-hl')`))) c.fail("The highlight goes from the page as it turns");
    await sleep(1200); await c.p.key("ArrowLeft"); await sleep(1300);
    await pick("the feet, already", 4, 8); await sleep(1200); // "feet"
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".word-drawer")`))) return c.fail("One word selected didn't open the drawer");
    await c.p.eval(`getSelection().removeAllRanges()`); await sleep(700);
    const foot = () => c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`);
    const was = await foot();
    const v = await c.p.eval<[number, number]>(`(() => { const r = document.querySelector(".pdf-view").getBoundingClientRect(); return [r.right - 20, r.top + 60]; })()`);
    await c.p.tapAt(v[0], v[1]); await sleep(600);
    if (await c.p.eval<boolean>(`!!document.querySelector(".word-drawer")`)) c.fail("A tap on the page didn't close the drawer");
    if ((await foot()) !== was) c.fail("The tap that closed the drawer turned the page");
  } },
  { id: "pdf-rtl", name: "A PDF that reads right to left: ← turns forward", hash: "#home", steps: async (c) => {
    await openPdf(c, true);
    await c.p.key("ArrowLeft"); await sleep(1300);
    const foot = await c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`);
    if (!/^2/.test(foot)) c.fail(`← went to “${foot}”`);
    if (c.p.device.width >= 900 && !(await c.p.eval<boolean>(`document.querySelector('[data-page="2"]').getBoundingClientRect().left > document.querySelector('[data-page="3"]').getBoundingClientRect().left`))) c.fail("Page 2 isn't on the right");
  } },
  { id: "pdf-zoom", name: "A PDF page by page, zoomed in: a finger moves about the page", hash: "#home", steps: async (c) => {
    await openPdf(c);
    for (let i = 0; i < 4; i++) { await c.p.tap('.pdf-bar [aria-label="Bigger"]'); await sleep(200); }
    await sleep(900);
    if (c.p.device.touch) { await swipe(c, ".pdf-view", [0.8, 0.5], [0.3, 0.5]); await sleep(700); }
    if (!/^1 /.test(await c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`))) c.fail("A finger on the zoomed page turned it");
    await c.p.key("ArrowRight"); await sleep(1500);
    if (!/^2/.test(await c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`))) c.fail("→ didn't turn the zoomed page");
  } },
  { id: "pdf-slider", name: "A PDF: the slider goes to its last page, wider than the others", hash: "#home", steps: async (c) => {
    await openPdf(c);
    const r = await c.p.eval<{ x: number; y: number; w: number }>(`(() => { const r = document.querySelector(".pdf-foot input").getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; })()`);
    await c.p.tapAt(r.x + r.w - 4, r.y); await sleep(1300);
    if (!/^8 of 8$/.test(await c.p.eval<string>(`document.querySelector(".pdf-foot > span")?.textContent ?? ""`))) c.fail("The slider didn't go to the last page");
  } },
  { id: "pdf-view-menu", name: "A PDF's View menu", hash: "#home", steps: async (c) => {
    await openPdf(c);
    if (!(await c.p.tap('.pdf-bar [aria-label="View"]'))) return c.fail("No View menu");
    await sleep(300);
    if (!(await c.p.eval<boolean>(`(() => { const l = document.querySelector(".pdf-bar .menu-list"); if (!l) return false; const r = l.getBoundingClientRect(); return l.contains(document.elementFromPoint(r.left + r.width / 2, r.bottom - 12)); })()`))) c.fail("The menu is under the page");
  } },
  { id: "pdf-scroll", name: "A PDF as one scroll, from the page it was on", hash: "#home", steps: async (c) => {
    await openPdf(c);
    await c.p.key("ArrowRight"); await sleep(1200); await c.p.key("ArrowRight"); await sleep(1200);
    await c.p.tap('.pdf-bar [aria-label="View"]'); await sleep(300);
    if (!(await c.p.tapText("Scroll", ".pdf-bar"))) return c.fail("No Scroll in the View menu");
    await sleep(1500);
    const n = await c.p.eval<string>(`document.querySelector(".pdf-pageno")?.textContent ?? ""`);
    if (n !== (c.p.device.width >= 900 ? "4 / 8" : "3 / 8")) c.fail(`The scroll opened at “${n}”`);
  } },
  { id: "epub-aa", name: "An EPUB with the Aa panel open (inside the reader)", hash: "#home", steps: async (c) => {
    await openEpub(c);
    if (!(await c.p.tap(".epub-bar .aa-btn"))) return c.fail("No Aa button");
    await sleep(400);
    const inside = await c.p.eval<boolean>(`!!document.querySelector(".epub-dlg .read-panel")`);
    if (!inside) return c.fail("The Aa panel didn't open inside the reader");
    const px = () => c.p.eval<string>(`getComputedStyle(document.querySelector(".epub-text")).fontSize`);
    const before = await px();
    await c.p.tap('.read-panel [aria-label="Larger text"]'); await sleep(500);
    if (before === (await px())) c.fail("Larger text didn't change the book's text");
  } },
  { id: "note-images", name: "A note with pictures", hash: "#home", core: true, steps: async (c) => {
    const r = await c.p.eval(`__audit.images().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); return x; })`) as { images?: string[] } | undefined;
    if (r?.images?.length !== 2) return c.fail("Adding the two pictures didn't work");
    if (!r.images.every((p) => /^Images\/Image \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d( \d+)?\.(jpg|png)$/.test(p))) c.fail(`Unexpected image paths: ${r.images.join(", ")}`);
    await sleep(1200);
    const shown = await c.p.eval<number[]>(`[...document.querySelectorAll(".img-embed img")].map((i) => i.naturalWidth)`);
    if (shown.length !== 2 || shown.some((w) => !w)) c.fail(`Expected 2 pictures shown, found ${JSON.stringify(shown)}`);
    if (shown[0] !== 2400) c.fail(`The photo should be shrunk to 2400 px wide, it's ${shown[0]}`);
    const over = await c.p.eval<number>(`(() => { const col = document.querySelector(".note-card-main")?.getBoundingClientRect(); return Math.max(0, ...[...document.querySelectorAll(".img-embed")].map((e) => e.getBoundingClientRect().right - (col?.right ?? 0))); })()`);
    if (over > 1) c.fail(`A picture runs ${Math.round(over)}px past the note`);
    // beside the list (wide screens): the note's row shows its first picture
    if (await c.p.eval<boolean>(`!!document.querySelector(".nlist-row[aria-current]")`)) {
      if (!(await c.p.eval<boolean>(`!!document.querySelector(".nlist-row[aria-current] .nl-thumb img")?.naturalWidth`))) c.fail("The note's row in the list has no picture");
    }
  } },
  { id: "note-image-medium", name: "A picture set to Medium", hash: "#home", on: ["mac", "tablet"], steps: async (c) => {
    await c.p.eval(`__audit.images().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1200);
    if (!(await c.p.tap(".img-embed .img-more .menu > button"))) return c.fail("No ⋯ on the picture");
    await sleep(300);
    if (!(await c.p.tapText("Medium", ".menu-list"))) return c.fail("No Medium in the picture's menu");
    await sleep(700);
    // a short picture (a strip of a screenshot): its menu shows whole (it was cut off at the picture's edge)
    await c.p.eval(`__audit.addPicture(decodeURIComponent(location.hash.slice(5)), 900, 120)`);
    await sleep(1200);
    await c.p.eval(`(() => { const all = document.querySelectorAll(".img-embed"); const e = all[all.length - 1]; e.scrollIntoView({ block: "center" }); })()`);
    await sleep(400);
    const opened = await c.p.eval<boolean>(`(() => { const all = document.querySelectorAll(".img-embed .img-more .menu > button"); const b = all[all.length - 1]; if (!b) return false; b.click(); return true; })()`);
    if (!opened) return c.fail("No ⋯ on the short picture");
    await sleep(300);
    const hidden = await c.p.eval<string[]>(`[...document.querySelectorAll(".img-embed .menu-list button")].filter((b) => { const r = b.getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !el || !b.contains(el); }).map((b) => b.textContent)`);
    if (hidden.length) c.fail(`The picture's menu is cut off or covered: ${hidden.join(", ")}`);
    await c.p.key("Escape");
    await sleep(700);
    const w = await c.p.eval<number>(`document.querySelector(".img-embed")?.getBoundingClientRect().width ?? 0`);
    if (Math.abs(w - 480) > 2) c.fail(`Medium should be 480px wide, it's ${Math.round(w)}`);
    const text = await c.p.eval<string>(`__audit.read(decodeURIComponent(location.hash.slice(5)) + ".md") ?? __audit.read(decodeURIComponent(location.hash.slice(5))) ?? ""`);
    if (!/\|480\]\]/.test(text)) c.fail("The embed didn't get |480");
  } },
  { id: "note-image-drag", name: "A picture dragged narrower by its corner", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.images().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1200);
    const drag = (dx: number, type: string) => c.p.eval<number>(`(async () => {
      const h = document.querySelector(".img-embed .img-size"); const r = h.getBoundingClientRect();
      const x = r.left + 22, y = r.top + 22;
      const o = (cx) => ({ bubbles: true, cancelable: true, pointerId: 1, pointerType: "${type}", button: 0, clientX: cx, clientY: y });
      h.setPointerCapture = () => {};
      h.dispatchEvent(new PointerEvent("pointerdown", o(x)));
      for (let i = 1; i <= 5; i++) h.dispatchEvent(new PointerEvent("pointermove", o(x + ${dx} * i / 5)));
      h.dispatchEvent(new PointerEvent("pointerup", o(x + ${dx})));
      await new Promise((r) => setTimeout(r, 900));
      return document.querySelector(".img-embed").getBoundingClientRect().width;
    })()`);
    const full = await c.p.eval<number>(`document.querySelector(".img-embed").getBoundingClientRect().width`);
    const w = await drag(-120, "touch");
    if (Math.abs(w - (full - 120)) > 2) c.fail(`Dragged 120px narrower it should be ${Math.round(full - 120)}px, it's ${Math.round(w)}`);
    const text = () => c.p.eval<string>(`__audit.read(decodeURIComponent(location.hash.slice(5)) + ".md") ?? __audit.read(decodeURIComponent(location.hash.slice(5))) ?? ""`);
    if (!(await text()).includes(`|${Math.round(full - 120)}]]`)) c.fail("The dragged width isn't in the embed");
    const back = await drag(400, "pen");
    if (Math.abs(back - full) > 2) c.fail(`Dragged past the edge it should be full (${Math.round(full)}px), it's ${Math.round(back)}`);
    if (/\.jpg\|\d+\]\]/.test(await text())) c.fail("Full width shouldn't keep a number");
    await drag(-120, "mouse");
  } },
  { id: "sh-image", name: "A picture full screen", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.images().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1200);
    if (!(await c.p.tap(".img-embed .img-open"))) return c.fail("Couldn't tap the picture");
    await sleep(800);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog.img-dlg[open] .img-view img")?.naturalWidth`))) c.fail("The viewer didn't show the picture");
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog.img-dlg[open] .img-alt input")`))) c.fail("No alt text field in the viewer");
  } },
  { id: "note-image-drop", name: "Dropping and pasting pictures into a note", hash: "#home", on: ["mac"], steps: async (c) => {
    await c.p.eval(`__audit.images().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1500);
    const dropped = await c.p.eval<boolean>(`(async () => {
      const f = await __audit.pictureFile(1200, 900, "image/jpeg");
      const dt = new DataTransfer(); dt.items.add(f);
      const line = document.querySelector(".cm-content .cm-line"); const r = line.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 20, clientY: r.top + r.height / 2 };
      line.dispatchEvent(new DragEvent("dragover", opts));
      line.dispatchEvent(new DragEvent("drop", opts));
      return true;
    })()`);
    if (!dropped) return c.fail("Couldn't drop");
    await sleep(1500);
    let n = await c.p.eval<number>(`document.querySelectorAll(".img-embed img").length`);
    if (n !== 3) c.fail(`After a drop, expected 3 pictures, found ${n}`);
    await c.p.eval(`(async () => {
      const f = await __audit.pictureFile(800, 500, "image/png");
      const dt = new DataTransfer(); dt.items.add(f);
      document.querySelector(".cm-content").dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }));
    })()`);
    await sleep(1500);
    n = await c.p.eval<number>(`document.querySelectorAll(".img-embed img").length`);
    if (n !== 4) c.fail(`After a paste, expected 4 pictures, found ${n}`);
    // dropped outside the text (on the title): at the end
    await c.p.eval(`(async () => {
      const f = await __audit.pictureFile(600, 600, "image/jpeg");
      const dt = new DataTransfer(); dt.items.add(f);
      const h = document.querySelector(".note-card-main h1, .note-card-main .title-input"); const r = h.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.left + 10, clientY: r.top + 5 };
      h.dispatchEvent(new DragEvent("dragover", opts)); h.dispatchEvent(new DragEvent("drop", opts));
    })()`);
    await sleep(1500);
    // counted in the note's text: the editor draws only the ones near the screen
    n = await c.p.eval<number>(`((__audit.read(decodeURIComponent(location.hash.slice(5)) + ".md") ?? __audit.read(decodeURIComponent(location.hash.slice(5))) ?? "").match(/!\\[\\[Image /g) ?? []).length`);
    if (n !== 5) c.fail(`After a drop on the title, expected 5 pictures in the note, found ${n}`);
    if (await c.p.eval<boolean>(`[...document.querySelectorAll(".cm-line")].some((l) => /!\\[\\[Image /.test(l.textContent))`)) c.fail("A picture's line shows its Markdown, not the picture");
  } },
  { id: "sh-settings-pictures", name: "Settings → Vault & sync, a picture no note shows", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.unusedImage()`);
    await sleep(600);
    await sheet({ kind: "data", section: "vault" })(c);
    await sleep(800);
    const text = await c.p.eval<string>(`(() => { const s = document.querySelector("#pics-title")?.closest("section"); s?.scrollIntoView({ block: "center" }); return s?.innerText ?? ""; })()`);
    if (!/\d+ pictures in notes/.test(text)) c.fail(`The Pictures section doesn't count the pictures: ${text.slice(0, 120)}`); // earlier screens' pictures may be there too
    if (!/One isn't in any note/.test(text)) c.fail("The unused picture isn't listed");
    await sleep(300);
  } },
  // what goes with a locked note (PLAN.md §55)
  { id: "note-lock-pictures", name: "A note with pictures, locked: they're locked files, at their widths", hash: "#home", steps: async (c) => {
    const at = await c.p.eval<string>(`__audit.lockedPictures().then((n) => { location.hash = "#doc/" + n.split("/").map(encodeURIComponent).join("/"); return n; })`);
    if (!(await c.p.waitFor(`document.querySelectorAll(".file-pic img").length === 2`, 8000))) return c.fail("The two pictures don't show in the locked note");
    const body = await c.p.eval<string>(`__audit.read(${JSON.stringify(at)}) ?? ""`);
    if (/!\[\[(?!Attachments\/)/.test(body)) c.fail(`A picture isn't a locked file: ${body.slice(-160)}`);
    const w = await c.p.eval<number>(`Math.min(...[...document.querySelectorAll(".file-pic img")].map((x) => Math.round(x.getBoundingClientRect().width)))`);
    if (w !== 180) c.fail(`The picture that was 180 px wide is ${w}`);
  } },
  { id: "sh-private-left", name: "Locked notes, with pictures an earlier version left readable", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.lockedPictures(true)`); await sleep(500);
    await sheet({ kind: "private" })(c); await sleep(300);
    const said = () => c.p.eval<string>(`(document.querySelector("dialog[open]")?.innerText ?? "").replace(/\\s+/g, " ")`);
    if (!/2 pictures of your locked notes aren't locked yet/.test(await said())) c.fail(`It isn't said: ${(await said()).slice(0, 200)}`);
  } },
  { id: "sh-private-left-done", name: "Locked notes, after Lock them too", hash: "#home", steps: async (c) => {
    const at = await c.p.eval<string>(`__audit.lockedPictures(true)`); await sleep(500);
    await sheet({ kind: "private" })(c); await sleep(300);
    const files = () => c.p.eval<number>(`+(/(\\d+) locked files? attached/.exec(document.querySelector("dialog[open]").innerText)?.[1] ?? 0)`), before = await files();
    if (!(await c.p.tapText("Lock them too", "dialog[open]"))) return c.fail("No Lock them too");
    if (!(await c.p.waitFor(`!/locked yet/.test(document.querySelector("dialog[open]").innerText)`, 8000))) c.fail("The line stayed after Lock them too");
    await sleep(300);
    if ((await files()) < before + 2) c.fail(`It still counts ${await files()} locked files`);
    if (/!\[\[(?!Attachments\/)/.test(await c.p.eval<string>(`__audit.read(${JSON.stringify(at)}) ?? ""`))) c.fail("A picture isn't a locked file");
  } },
  { id: "sh-settings-export", name: "Settings → Backup and more, a backup made", hash: "#home", steps: async (c) => {
    await sheet({ kind: "data", section: "more" })(c); await sleep(300);
    if (!(await c.p.tapText("Export backup", "dialog[open]"))) return c.fail("No Export backup");
    if (!(await c.p.waitFor(`/Save the backup/.test(document.querySelector("dialog[open]").innerText)`, 8000))) return c.fail("No file to save");
    await c.p.eval(`[...document.querySelectorAll("dialog[open] button")].find((b) => /Save the backup/.test(b.innerText)).scrollIntoView({ block: "center" })`); await sleep(300);
    if (!/\d+ files, \d+ of them locked/.test(await c.p.eval<string>(`document.querySelector("dialog[open]").innerText`))) c.fail("It doesn't say how many are locked in it");
  } },
  { id: "settings-old-food", name: "Settings → Backup and more, the old food log deleted", hash: "#home", steps: async (c) => {
    await sheet({ kind: "data", section: "more" })(c); await sleep(300);
    const said = () => c.p.eval<boolean>(`/still in your vault/.test(document.body.innerText)`);
    if (!(await said())) return c.fail("It doesn't say the food log's files are still there");
    if (!(await c.p.tapText("Delete them", "dialog[open]"))) return c.fail("No Delete them");
    await sleep(400);
    if (!(await c.p.tapText("Delete it"))) return c.fail("It didn't ask first");
    await sleep(500);
    if (await said()) c.fail("The line stayed after deleting");
  } },
  // ── the PIN lock (PLAN.md §58) ──
  { id: "note-pin", name: "A locked note, locked with the PIN", hash: doc("Notes/Locked thoughts.md"), core: true, steps: async (c) => {
    await pinLock(c, true);
    if (await c.p.eval<boolean>(`/Private things/.test(document.body.innerText)`)) c.fail("The locked note's text shows");
    if (await c.p.eval<boolean>(`__audit.onDisk("Private things, locked")`)) c.fail("Its text is on the disk, readable");
    if (!(await typePin(c, "111112"))) return;
    if (!(await c.p.waitFor(`/Wrong PIN · 9 tries left/.test(document.body.innerText)`, 8000))) c.fail("A wrong PIN isn't said");
  } },
  { id: "note-pin-open", name: "The same after the PIN", hash: doc("Notes/Locked thoughts.md"), steps: async (c) => {
    await pinLock(c, true);
    if (!(await typePin(c, "482915"))) return;
    if (!(await c.p.waitFor(`/Private things/.test(document.body.innerText)`, 8000))) return c.fail("The PIN doesn't open it");
    await sleep(500);
    if (await c.p.eval<boolean>(`__audit.onDisk("Private things, locked")`)) c.fail("Opening it wrote its text on the disk");
  } },
  { id: "note-pin-forgot", name: "Forgot the PIN: the passphrase, then a new PIN", hash: "#home", steps: async (c) => {
    await pinLock(c, true);
    await sheet({ kind: "private" })(c);
    if (!(await c.p.tapText("Forgot the PIN?", "dialog[open]"))) return c.fail("No Forgot the PIN");
    await sleep(200);
    await c.p.eval(`document.querySelector("dialog[open] input[type=password]").focus()`);
    await c.p.type(AUDIT_PASS);
    if (!(await c.p.tapText("Open locked notes", "dialog[open]"))) return c.fail("No Open locked notes");
    if (!(await c.p.waitFor(`/Choose a new PIN/.test(document.querySelector("dialog[open]")?.innerText ?? "")`, 8000))) return c.fail("It doesn't ask for a new PIN");
    await typePin(c, "730164", "dialog[open]");
    await c.p.eval(`document.querySelectorAll("dialog[open] .note-pin-input")[1].focus()`);
    await c.p.type("730164"); await sleep(200);
    if (!(await c.p.tapText("Set the new PIN", "dialog[open]"))) return c.fail("No Set the new PIN");
    if (!(await c.p.waitFor(`/The new PIN is set/.test(document.querySelector("dialog[open]")?.innerText ?? "")`, 10000))) c.fail("The new PIN isn't set");
  } },
  { id: "note-pin-away", name: "Back after 6 minutes with a locked note open", hash: doc("Notes/Locked thoughts.md"), steps: async (c) => {
    await pinLock(c, false);
    await c.p.eval(`__audit.away(4)`);
    if (!(await c.p.eval<boolean>(`/Private things/.test(document.body.innerText)`))) c.fail("Locked after 4 minutes");
    await c.p.eval(`__audit.away(6)`);
    if (!(await c.p.waitFor(`!/Private things/.test(document.body.innerText) && !!document.querySelector(".locked-body .note-pin")`, 8000))) c.fail("Still open after 6 minutes");
  } },
  { id: "note-pin-gate", name: "Back to a drawing in a locked note that isn't saved", hash: doc("Notes/Locked thoughts.md"), steps: async (c) => {
    await pinLock(c, false);
    await sheet({ kind: "sketch", note: "Notes/Locked thoughts.md" })(c);
    await c.p.eval(`__audit.away(6)`);
    if (!(await c.p.waitFor(`!!document.querySelector(".note-gate[open]")`, 5000))) return c.fail("No PIN over the drawing");
    await c.p.key("Escape"); await sleep(200);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".note-gate[open]")`))) c.fail("Esc takes the cover off");
  } },
  { id: "note-pin-gate-open", name: "The same after the PIN: the drawing is still there", hash: doc("Notes/Locked thoughts.md"), steps: async (c) => {
    await pinLock(c, false);
    await sheet({ kind: "sketch", note: "Notes/Locked thoughts.md" })(c);
    await c.p.eval(`__audit.away(6)`); await sleep(300);
    if (!(await typePin(c, "482915", ".note-gate"))) return;
    if (!(await c.p.waitFor(`!document.querySelector(".note-gate") && !!document.querySelector("dialog[open]")`, 8000))) c.fail("The drawing isn't back");
  } },
  { id: "notes-pin", name: "Notes, locked with the PIN", hash: "#notes", steps: async (c) => {
    await pinLock(c, true); await sleep(300);
    if (await c.p.eval<boolean>(`/Private things/.test(document.body.innerText)`)) c.fail("A locked note's text shows in the list");
  } },
  { id: "sh-capture-pin", name: "A new locked note while they're locked", hash: "#home", steps: async (c) => {
    await pinLock(c, true);
    await sheet({ kind: "capture", init: { text: "A thought to lock" } })(c);
    if (!(await c.p.tapText("Note", "dialog[open]"))) c.fail("No Note");
    await sleep(200);
    if (!(await c.p.tapText("Lock", "dialog[open]"))) return c.fail("No Lock");
    await sleep(200);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog[open] .note-pin-input")`))) c.fail("It doesn't ask for the PIN");
  } },
  { id: "sh-private-pin", name: "Locked notes, locked with the PIN", hash: "#home", steps: async (c) => { await pinLock(c, true); await sheet({ kind: "private" })(c); } },
  { id: "sh-private-pin-open", name: "Locked notes, with the PIN lock on and open", hash: "#home", steps: async (c) => {
    await pinLock(c, false);
    await sheet({ kind: "private" })(c);
    if (!(await c.p.tapText("Change PIN", "dialog[open]"))) return c.fail("No Change PIN");
    await sleep(200);
    if (!(await typePin(c, "482915", "dialog[open]"))) return;
    await sleep(300);
  } },
  { id: "sh-face", name: "Touch ID for locked notes, with a made-up passkey device (only with --site)", hash: "#home", steps: async (c) => {
    if (!(await c.p.eval<boolean>(`location.protocol === "https:"`))) return; // passkeys need an https address
    await c.p.send("WebAuthn.enable", {});
    const { authenticatorId } = (await c.p.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", ctap2Version: "ctap2_1", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: true, automaticPresenceSimulation: true } })) as { authenticatorId: string };
    await pinLock(c, false);
    await sheet({ kind: "private" })(c);
    const press = async (re: string) => {
      const ok = await c.p.waitFor(`[...document.querySelectorAll("dialog[open] button")].some((b) => ${re}.test(b.innerText) && !b.disabled)`, 4000);
      const name = ok && await c.p.eval<string>(`[...document.querySelectorAll("dialog[open] button")].find((b) => ${re}.test(b.innerText)).innerText`);
      if (!name || !(await c.p.tapText(name, "dialog[open]"))) { c.fail(`No button ${re}`); return false; }
      await sleep(500);
      return true;
    };
    if (!(await press("/^Use .* too$/")) || !(await press("/^Set up/"))) return;
    if (!(await typePin(c, "482915", "dialog[open]")) || !(await press("/^Finish/"))) return;
    if (!(await c.p.waitFor(`[...document.querySelectorAll("dialog[open] button")].some((b) => /^Stop using/.test(b.innerText))`, 8000))) return c.fail(`Not set up: ${await c.p.eval<string>(`document.querySelector("dialog[open]").innerText.slice(0, 500)`)}`);
    if (!(await press("/^Lock now$/")) || !(await press("/^Use /"))) return;
    if (!(await c.p.waitFor(`/open now/.test(document.querySelector("dialog[open]").innerText)`, 8000))) c.fail(`It doesn't open them: ${await c.p.eval<string>(`document.querySelector("dialog[open]").innerText.slice(0, 300)`)}`);
    await c.p.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
    await c.p.send("WebAuthn.disable", {});
  } },
  { id: "sh-export-pin", name: "Export while the notes are locked", hash: "#home", steps: async (c) => {
    await pinLock(c, true);
    await sheet({ kind: "data", section: "more" })(c); await sleep(300);
    await c.p.eval(`document.querySelector("dialog[open] .note-pin")?.scrollIntoView({ block: "center" })`); await sleep(200);
    if (!(await c.p.eval<boolean>(`!!document.querySelector("dialog[open] .note-pin-input")`))) c.fail("It doesn't ask for the PIN first");
  } },
  { id: "sh-notelock", name: "PIN lock: before it's on", hash: "#home", steps: sheet({ kind: "noteLock" }) },
  { id: "sh-notelock-pin", name: "PIN lock: choosing the PIN", hash: "#home", steps: async (c) => {
    await notelockTo(c);
    await typePin(c, "123456", "dialog[open]"); await sleep(200);
    if (!(await c.p.eval<boolean>(`/guessed first/.test(document.querySelector("dialog[open]").innerText)`))) c.fail("123456 is taken without a word");
  } },
  { id: "sh-notelock-done", name: "PIN lock: turned on", hash: "#home", steps: async (c) => {
    await notelockTo(c);
    await typePin(c, "482915", "dialog[open]");
    await c.p.eval(`document.querySelectorAll("dialog[open] .note-pin-input")[1].focus()`);
    await c.p.type("482915"); await sleep(200);
    if (!(await c.p.tapText("Turn it on", "dialog[open]"))) return c.fail("No Turn it on");
    if (!(await c.p.waitFor(`/The PIN lock is on/.test(document.querySelector("dialog[open]")?.innerText ?? "")`, 10000))) return c.fail("It didn't turn on");
    if (await c.p.eval<boolean>(`__audit.onDisk("Private things, locked")`)) c.fail("A locked note is still readable on the disk");
  } },
  { id: "sh-private", name: "Passphrase for locked notes", hash: "#home", steps: sheet({ kind: "private" }) },
  { id: "note-files", name: "A note with locked files", hash: "#home", core: true, steps: async (c) => {
    const r = await c.p.eval(`__audit.files().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); return x; })`) as { files?: string[] } | undefined;
    if (!r?.files || r.files.length !== 4) c.fail("Attaching the four files didn't work");
    await sleep(1200);
    const cards = await c.p.eval(`document.querySelectorAll(".file-card:not(.loading):not(.locked), .file-pic").length`);
    if (cards !== 4) c.fail(`Expected 4 opened files in the note, found ${cards}`);
  } },
  { id: "note-file-epub-menu", name: "A zipped EPUB attached as the note's last line: its ⋯ menu above the note's head and the format bar", hash: "#home", on: ["mac"], steps: async (c) => {
    await c.p.eval(`__audit.epubNote("attach").then((n) => { location.hash = "#doc/" + n.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1400);
    const card = await c.p.eval<string>(`document.querySelector(".file-card:not(.loading)")?.textContent ?? ""`);
    if (!/EPUB/.test(card)) c.fail(`The card doesn't say EPUB: “${card}”`);
    if (/\.zip/.test(card)) c.fail("The card shows the .zip");
    if (!(await c.p.tap('.file-card .menu > button'))) return c.fail("No ⋯ on the file card");
    await sleep(300);
    // every item is what's on top at its own middle: nothing (the note's head, the format bar) is drawn over it
    const hidden = await c.p.eval<string>(`(() => { const l = document.querySelector(".menu-list"); if (!l) return "no menu"; const bad = []; for (const b of l.querySelectorAll("button")) { const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const top = document.elementFromPoint(x, y); if (y < 0 || y > innerHeight || !top || !b.contains(top)) bad.push(b.textContent + " under " + (top?.className || top?.tagName || "nothing")); } return bad.join("; "); })()`);
    if (hidden) c.fail(`The file's menu: ${hidden}`);
    // and it opens next to its ⋯
    const gap = await c.p.eval<number>(`(() => { const l = document.querySelector(".menu-list").getBoundingClientRect(), b = document.querySelector(".file-card .menu > button").getBoundingClientRect(); return Math.min(Math.abs(l.top - b.bottom), Math.abs(b.top - l.bottom)); })()`);
    if (gap > 12) c.fail(`The file's menu opens ${Math.round(gap)} px from its button`);
  } },
  { id: "note-file-epub-open", name: "A zipped EPUB attached to a note opens in the EPUB reader", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.epubNote("attach").then((n) => { location.hash = "#doc/" + n.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(1400);
    await c.p.eval(`document.querySelector(".file-card .file-open")?.scrollIntoView({ block: "center" })`);
    if (!(await c.p.tap(".file-card .file-open"))) return c.fail("No file card to open");
    await sleep(1800);
    if (!(await c.p.eval<boolean>(`!!document.querySelector(".epub-dlg[open]")`))) return c.fail("Open didn't open the EPUB reader");
    if (!(await c.p.eval<boolean>(`(document.querySelector(".epub-text")?.textContent ?? "").includes("The path leaves the village")`))) c.fail("The book's text isn't in the reader");
  } },
  { id: "note-files-locked", name: "Locked files without the passphrase", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.files().then((x) => { location.hash = "#doc/" + x.note.split("/").map(encodeURIComponent).join("/"); })`);
    await sleep(800);
    await c.p.eval(`__audit.lockDevice()`);
    await sleep(900);
    const locked = await c.p.eval(`document.querySelectorAll(".file-card.locked").length`);
    if (locked !== 4) c.fail(`Expected 4 locked file cards, found ${locked}`);
  } },
  { id: "note-drop-epub", name: "A zipped EPUB dropped on a note: in the Library, linked from the note", hash: "#home", steps: async (c) => {
    const note = await c.p.eval<string>(`__audit.epubNote("drop").then((n) => { location.hash = "#doc/" + n.split("/").map(encodeURIComponent).join("/"); return n; })`);
    await sleep(1200);
    const body = await c.p.eval<string>(`__audit.read(${JSON.stringify(note)}) ?? ""`);
    if (!/\[\[A Small Book of Walks( \d+)?\]\]/.test(body)) c.fail(`The note doesn't link to the book: ${body.slice(-160)}`);
    if (/file-card|\.zip/.test(body)) c.fail("The EPUB became a locked file too");
  } },
  { id: "sh-file-image", name: "A locked picture, full screen", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.files().then((x) => __audit.sheet({ kind: "file", path: x.files[0], note: x.note }))`);
    await sleep(900);
  } },
  { id: "sh-file-text", name: "A locked text file, full screen", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.files().then((x) => __audit.sheet({ kind: "file", path: x.files[2], note: x.note }))`);
    await sleep(900);
  } },
  { id: "sh-file-pdf", name: "A locked PDF in the reader", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.files().then((x) => __audit.sheet({ kind: "pdf", path: x.note, file: x.files[1] }))`);
    await sleep(1800);
    const pages = await c.p.eval(`document.querySelectorAll("dialog[open] [data-page]").length`);
    if (!pages) c.fail("The locked PDF didn't open in the reader");
  } },
  { id: "sh-private-files", name: "Passphrase sheet, with locked files", hash: "#home", steps: async (c) => {
    await c.p.eval(`__audit.files()`);
    await sleep(300);
    await sheet({ kind: "private" })(c);
  } },
  { id: "sh-cook", name: "Cook mode", hash: doc("Recipes/Shakshuka.md"), steps: sheet({ kind: "cook", path: "Recipes/Shakshuka.md" }) },
  { id: "sh-cook-steps", name: "Cook mode, a step", hash: doc("Recipes/Shakshuka.md"), steps: async (c) => { await sheet({ kind: "cook", path: "Recipes/Shakshuka.md" })(c); if (c.p.device.width < 900) await c.p.tapText("Steps", "dialog[open]"); await sleep(300); await c.p.tapText("Next", "dialog[open]"); await sleep(400); } },
  { id: "sh-shop", name: "Add to shopping list", hash: doc("Recipes/Shakshuka.md"), steps: sheet({ kind: "shop", path: "Recipes/Shakshuka.md" }) },
  { id: "sh-timer", name: "Start a fast", hash: doc("Habits/Fast.md"), steps: sheet({ kind: "timer", path: "Habits/Fast.md" }) },
  { id: "sh-sit", name: "Session timer", hash: doc("Habits/Meditation.md"), steps: sheet({ kind: "sit", path: "Habits/Meditation.md" }) },
  { id: "sh-sit-late", name: "A session that ended last night with the app closed", hash: doc("Habits/Meditation.md"), steps: async (c) => {
    const at = new Date(); at.setDate(at.getDate() - 1); at.setHours(21, 0, 0, 0);
    const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, "0")}-${String(at.getDate()).padStart(2, "0")}`;
    const log = () => c.p.eval<string>(`(__audit.read("Habits/Meditation.md") ?? "").split("\\n").filter((l) => /^- \\d{4}/.test(l)).join("\\n")`);
    const before = await log();
    await c.p.eval(`localStorage.setItem("knowledgePath.sit", ${JSON.stringify(JSON.stringify({ path: "Habits/Meditation.md", title: "Meditation", total: 20 * 60_000, settle: 0, interval: 0, volume: "medium", started: at.getTime(), pausedMs: 0, lastBell: 0 }))})`);
    await c.p.eval(`location.reload()`).catch(() => {}); await sleep(1500);
    await c.p.waitFor("window.__audit && __audit.ready()"); await sleep(1500);
    const was = before.split("\n"), added = (await log()).split("\n").filter((l) => !was.includes(l));
    if (added.length !== 1 || !added[0].includes(day)) c.fail(`It should be logged on ${day}: ${added.join(" | ") || "nothing new in the log"}`);
    await sheet({ kind: "sit", path: "Habits/Meditation.md" })(c); await sleep(400);
  } },
  { id: "sh-sit-extra", name: "A session past its end, the extra time added", hash: doc("Habits/Meditation.md"), steps: async (c) => {
    const amount = () => c.p.eval<number>(`Number(/^- \\d{4}-\\d\\d-\\d\\d: (\\d+)/m.exec(__audit.read("Habits/Meditation.md") ?? "")?.[1] ?? 0)`);
    await c.p.eval(`localStorage.setItem("knowledgePath.sit", JSON.stringify({ path: "Habits/Meditation.md", title: "Meditation", total: 20 * 60_000, settle: 0, interval: 0, volume: "medium", started: Date.now() - 23 * 60_000, pausedMs: 0, lastBell: 0 }))`);
    await c.p.eval(`location.reload()`).catch(() => {}); await sleep(1500);
    await c.p.waitFor("window.__audit && __audit.ready()"); await sleep(1500);
    const was = await amount();
    await sheet({ kind: "sit", path: "Habits/Meditation.md" })(c); await sleep(400);
    await c.p.tapText("Add 3 min", "dialog[open]"); await sleep(300);
    if (await amount() !== was + 3) c.fail(`3 min should be added to ${was}: ${await amount()}`);
    await c.p.eval(`localStorage.setItem("knowledgePath.sit", JSON.stringify({ ...JSON.parse(localStorage.getItem("knowledgePath.sit")), over: true, logged: 20 }))`);
    await c.p.eval(`location.reload()`).catch(() => {}); await sleep(1500);
    await c.p.waitFor("window.__audit && __audit.ready()"); await sleep(1000);
    await sheet({ kind: "sit", path: "Habits/Meditation.md" })(c); await sleep(400);
  } },
  { id: "sh-person", name: "A person's details", hash: doc("People/Matthew Walker.md"), steps: sheet({ kind: "person", path: "People/Matthew Walker.md" }) },
  { id: "sh-period", name: "Period", hash: doc("Resources/Citizens.md"), steps: sheet({ kind: "period", path: "Resources/Citizens.md" }) },
  { id: "link-period", name: "A saved link with a period", hash: doc("Resources/Citizens.md") },
  { id: "sh-remind", name: "Reminder", hash: doc("Notes/Remind me.md"), steps: sheet({ kind: "remind", path: "Notes/Remind me.md" }) },
  { id: "sh-claude-key", name: "Claude key", hash: "#home", steps: sheet({ kind: "claudeKey" }) },
  { id: "sh-mentions", name: "Find links in this note", hash: doc("Notes/Long note.md"), steps: sheet({ kind: "mentions", path: "Notes/Long note.md" }) },
  { id: "sh-recipe-ask", name: "Ask Claude for a recipe", hash: "#recipes", steps: sheet({ kind: "recipeAsk" }) },
  { id: "sh-trip-new", name: "New trip", hash: "#trips", steps: sheet({ kind: "trip" }) },
  { id: "sh-trip", name: "Trip details", hash: doc("Trips/Lisbon.md"), steps: sheet({ kind: "trip", path: "Trips/Lisbon.md" }) },
  { id: "sh-place-add", name: "Add a place to a day", hash: doc("Trips/Lisbon.md"), steps: sheet({ kind: "place", path: "Trips/Lisbon.md", day: 1 }) },
  { id: "sh-place", name: "A place on a day", hash: doc("Trips/Lisbon.md"), steps: async (c) => {
    await c.p.eval(`__audit.hideToast()`);
    await c.p.tapText("Plan", ".trip-tabs");
    await sleep(300);
    await c.p.eval(`document.querySelector(".trip-day .stop-open")?.scrollIntoView({ block: "center" })`);
    await sleep(200);
    if (!(await c.p.tap(`.trip-day .stop-open`))) return c.fail("No stop to open");
    await sleep(600);
  } },
  { id: "sh-place-search", name: "Add a place: search as you type", hash: doc("Trips/Lisbon.md"), steps: async (c) => {
    await sheet({ kind: "place", path: "Trips/Lisbon.md", day: null })(c);
    await c.p.type("Belem");
    await sleep(1200);
    if (!(await c.p.eval<number>(`document.querySelectorAll(".place-hits button").length`))) return c.fail("No search results");
    if (!(await c.p.tap(`.place-hits button`))) return c.fail("Can't pick a result");
    await sleep(300);
    if (!(await c.p.eval<boolean>(`[...document.querySelectorAll("dialog[open] .place-geo")].some((e) => e.textContent.includes("38.69159"))`))) c.fail("Picking a result didn't set the location");
    if ((await c.p.eval<string>(`document.querySelector("dialog[open] input").value`)) !== "Tower of Belém") c.fail("Picking a result didn't set the name");
  } },
  { id: "sh-place-link", name: "Add a place: a Google Maps link pasted", hash: doc("Trips/Lisbon.md"), steps: async (c) => {
    await sheet({ kind: "place", path: "Trips/Lisbon.md", day: 2 })(c);
    await c.p.eval(`(() => { const i = document.querySelector("dialog[open] input"); const dt = new DataTransfer(); dt.setData("text", "https://www.google.com/maps/place/Pena+Palace/@38.78,-9.39,17z/data=!3d38.7876!4d-9.3906"); i.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(400);
    if ((await c.p.eval<string>(`document.querySelector("dialog[open] input").value`)) !== "Pena Palace") c.fail("The link's name didn't fill the name");
    if (!(await c.p.eval<boolean>(`document.querySelector("dialog[open] .place-geo")?.textContent.includes("38.78760")`))) c.fail("The link's location wasn't read");
    if ((await c.p.eval<string>(`[...document.querySelector("dialog[open] .card-head").querySelectorAll("button")].map((b) => b.textContent.trim()).join()`)) !== "Cancel,Save") c.fail("A pasted link doesn't count as unsaved: the head has no Cancel and Save");
  } },
  { id: "sh-trip-day", name: "Name a day", hash: doc("Trips/Lisbon.md"), steps: sheet({ kind: "tripDay", path: "Trips/Lisbon.md", day: 3 }) },
  { id: "sh-booking-add", name: "Add a booking", hash: doc("Trips/Lisbon.md"), steps: sheet({ kind: "booking", path: "Trips/Lisbon.md" }) },
  { id: "roadmap-made", name: "Make the roadmap from the draft (one stage left out)", hash: "#topics/Longevity", bottom: true, steps: async ({ p, fail }) => {
    await p.eval(`document.querySelector(".explore-tabs")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    if (!(await p.tap(`.explore-tabs button[role="tab"]:nth-child(2)`))) return fail("No Roadmap tab in Explore");
    await sleep(500);
    // leave out stage 3 with its own box, then make it
    await p.eval(`document.querySelectorAll(".roadmap-draft .stage-pick input")[2]?.click()`);
    await sleep(200);
    await p.eval(`[...document.querySelectorAll(".roadmap-draft .btn.primary")].find((b) => /Make the roadmap/.test(b.textContent))?.click()`);
    await sleep(900);
    const hash = await p.eval<string>("decodeURIComponent(location.hash)");
    if (hash !== "#doc/Paths/Longevity roadmap.md") return fail(`Making it didn't open the path (${hash})`);
    const path = await p.eval<string | undefined>(`__audit.read("Paths/Longevity roadmap.md")`);
    if (!path?.includes("## Stage 2 · Sleep and exercise in depth (≈4 weeks)") || path.includes("Reading the research")) fail("The path isn't what the draft said");
    if (!path?.includes("- [ ] [[Why We Sleep]]: Review chapters 1–4 with notes")) fail("A step from the library isn't linked to it");
    const res = await p.eval<string | undefined>(`__audit.read("Resources/Outlive The Science and Art of Longevity.md")`);
    if (!res?.includes("suggested: true") || !res.includes("enrich: pending")) fail("The new saved link isn't there, or isn't a suggestion");
    if (await p.eval<boolean>(`!!__audit.read("Resources/Bad Science.md")`)) fail("A saved link from a stage left out was made");
    if ((await p.eval<number>(`document.querySelectorAll(".stage").length`)) !== 2) fail("The path page doesn't show two stages");
    await p.eval(`__audit.hideToast()`);
  } },
  { id: "sh-roadmap", name: "Make a roadmap: the questions", hash: "#topics/Longevity", steps: sheet({ kind: "roadmap", topic: "Longevity" }) },
  { id: "sh-make-cards", name: "Make flashcards", hash: doc("Notes/Flashcards on sleep.md"), steps: sheet({ kind: "makeCards", path: "Notes/Flashcards on sleep.md" }) },
  { id: "sh-sketch", name: "Drawing, a stroke drawn", hash: doc("Notes/Long note.md"), core: true, steps: async (c) => {
    await sheet({ kind: "sketch", note: "Notes/Long note.md" })(c);
    const { width: w, height: h } = c.p.device;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 30; i++) pts.push([w * 0.25 + (w * 0.5 * i) / 30, h * 0.45 + Math.sin(i / 4) * 60]);
    await c.p.drag(pts);
    await sleep(500);
  } },
  { id: "sh-sketch-menu", name: "Drawing, the ••• panel (iPhone)", hash: doc("Notes/Long note.md"), on: ["phone"], steps: async (c) => {
    await sheet({ kind: "sketch", note: "Notes/Long note.md" })(c);
    if (!(await c.p.tap(`dialog[open] button[aria-label="More tools"], dialog[open] .tool-more`))) await c.p.tapText("More", "dialog[open]");
    await sleep(400);
  } },

  // ── Training ───────────────────────────────────────────────
  { id: "train", name: "Training → Today", hash: "#train", bottom: true },
  { id: "train-workouts", name: "Training → Workouts", hash: "#train/workouts", bottom: true },
  { id: "train-workout", name: "Training → a workout", hash: ({ train }) => `#train/workouts/${train.workout ?? ""}`, bottom: true },
  { id: "train-routines", name: "Training → Routines", hash: "#train/routines" },
  { id: "train-routine", name: "Training → a routine", hash: ({ train }) => `#train/routines/${train.routine ?? ""}` },
  { id: "train-exercises", name: "Training → Exercises", hash: "#train/exercises", bottom: true },
  { id: "train-history", name: "Training → History", hash: "#train/history" },
  { id: "train-settings", name: "Training → Settings", hash: "#train/settings", bottom: true },

  // ── Finance ────────────────────────────────────────────────
  { id: "fin-locked", name: "Finance, locked (PIN pad)", hash: "#finance" },
  { id: "fin", name: "Finance → Overview", hash: "#finance", finance: true, bottom: true },
  { id: "fin-cashflow", name: "Finance → Cash flow", hash: "#finance/cashflow", finance: true, bottom: true },
  {
    id: "fin-cashflow-recurring", name: "Finance → Cash flow, recurring and one-off", hash: "#finance/cashflow", finance: true, bottom: true,
    steps: async (c) => {
      const ok = await c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".seg button")].find((x) => x.textContent === "Recurring"); b?.click(); return !!b; })()`);
      if (!ok) return c.fail("No Recurring tab");
      await sleep(500);
      if (!(await c.p.eval<boolean>(`!!document.querySelector(".fin .split-bar")`))) c.fail("No recurring / one-off bar");
    },
  },
  { id: "fin-investments", name: "Finance → Investments", hash: "#finance/investments", finance: true },
  { id: "fin-projection", name: "Finance → Projection", hash: "#finance/projection", finance: true },
  { id: "fin-settings", name: "Finance → Settings", hash: "#finance/settings", finance: true, bottom: true },
  { id: "fin-investments-live", name: "Finance → Investments at market prices", hash: "#finance/investments", finance: true, steps: market },
  { id: "fin-holdings", name: "Finance → an investment's holdings", hash: "#finance/investments/ex-sp500", finance: true, bottom: true, steps: market },
  { id: "fin-track", name: "Finance → a pension estimated from a fund", hash: "#finance/investments/ex-pension", finance: true, steps: market },
  { id: "fin-rsu", name: "Finance → RSUs, vesting by year", hash: "#finance/investments/audit-rsu", finance: true, bottom: true, steps: rsu },
  { id: "fin-rsu-overview", name: "Finance → Overview with RSUs", hash: "#finance", finance: true, steps: rsu },
  {
    id: "fin-grant-sheet", name: "Finance → edit an RSU grant", hash: "#finance/investments/audit-rsu", finance: true,
    steps: async (c) => {
      await rsu(c);
      await c.p.eval(`document.querySelector('button[aria-label="Edit the NVDA grant"]')?.scrollIntoView({ block: "center" })`);
      await sleep(300);
      if (!(await c.p.tap(`button[aria-label="Edit the NVDA grant"]`))) c.fail("No Edit the grant button");
      await sleep(700);
      if (!(await isOpen(c.p))) c.fail("The grant sheet didn't open");
    },
  },
  {
    id: "fin-grant-typed", name: "Finance → an RSU grant, changed and not saved", hash: "#finance/investments/audit-rsu", finance: true,
    steps: async (c) => {
      await rsu(c);
      await c.p.eval(`document.querySelector('button[aria-label="Edit the NVDA grant"]')?.click()`);
      await sleep(700);
      await c.p.eval(`document.querySelector("dialog[open] input").focus()`);
      await c.p.type("1"); await sleep(300);
      await c.p.key("Escape"); await sleep(500);
      if (!(await c.p.eval<boolean>(`/Discard your changes/.test([...document.querySelectorAll("dialog[open]")].map((d) => d.innerText).join(" "))`))) c.fail("Esc didn't ask");
      await c.p.tapText("Keep editing", "dialog[open]"); await sleep(400);
    },
  },
  {
    id: "fin-rsu-sell", name: "Finance → RSUs, sell now or wait", hash: "#finance/investments/audit-rsu", finance: true,
    steps: async (c) => {
      await rsu(c);
      const ok = await c.p.eval<boolean>(`(() => { const h = [...document.querySelectorAll(".fold-title")].find((x) => x.textContent === "Sell now or wait"); h?.closest("section")?.scrollIntoView({ block: "start" }); scrollBy(0, -90); return !!h; })()`);
      if (!ok) c.fail("No Sell now or wait card");
      await sleep(400);
    },
  },
  {
    id: "fin-folded", name: "Finance → Overview with cards folded", hash: "#finance", finance: true,
    steps: async (c) => {
      for (const t of ["Net worth", "Upcoming payments"]) {
        const ok = await c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".fold-btn")].find((x) => x.querySelector(".fold-title")?.textContent === ${JSON.stringify(t)}); b?.click(); return !!b; })()`);
        if (!ok) c.fail(`No ${t} card to fold`);
        await sleep(200);
      }
      const folded = await c.p.eval<number>(`document.querySelectorAll(".fin-card.folded").length`);
      if (folded < 2) c.fail(`Only ${folded} cards folded`);
    },
  },
  {
    id: "fin-arrange", name: "Finance → arrange the Projection's cards", hash: "#finance/projection", finance: true,
    steps: async (c) => {
      if (!(await c.p.tap(`button[aria-label="Arrange the cards of Projection"]`))) c.fail("No Arrange button");
      await sleep(700);
      if (!(await isOpen(c.p))) c.fail("The Arrange sheet didn't open");
    },
  },
  {
    id: "fin-total-sheet", name: "Finance → choose what counts in the total", hash: "#finance/investments", finance: true,
    steps: async (c) => {
      const ok = await c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent === "Choose the total"); b?.click(); return !!b; })()`);
      if (!ok) c.fail("No Choose the total button");
      await sleep(700);
      if (!(await isOpen(c.p))) c.fail("The total sheet didn't open");
      if (!(await c.p.tap(`button[aria-label="Count Savings deposit in the total"]`))) c.fail("No switch for the savings deposit");
      await sleep(300);
    },
  },
  {
    id: "fin-left-out", name: "Finance → Overview with an investment left out", hash: "#finance", finance: true,
    steps: async (c) => { await c.p.eval(`__audit.financeLeaveOut("ex-deposit")`); await sleep(700); },
  },
  {
    id: "fin-whatif", name: "Finance → Projection, what if", hash: "#finance/projection", finance: true,
    steps: async (c) => {
      const tap = (text: string) => c.p.eval<boolean>(`(() => { const b = [...document.querySelectorAll(".what-if button")].find((x) => x.textContent === ${JSON.stringify(text)}); b?.click(); return !!b; })()`);
      if (!(await tap("Change by"))) c.fail("No Change by");
      await sleep(200);
      // type into the boxes (any number, past the buttons' old limits)
      const type = (label: string, v: string) => c.p.eval<string>(`(() => {
        const el = document.querySelector('input[aria-label="${label}"]');
        if (!el) return "missing";
        el.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(v)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.blur();
        return "ok";
      })()`);
      if ((await type("Change every return by", "-2.5")) !== "ok") c.fail("No box for the return change");
      await sleep(150);
      if ((await type("Monthly contributions", "450")) !== "ok") c.fail("No box for the contributions");
      await sleep(300);
      const shown = await c.p.eval<string[]>(`[...document.querySelectorAll(".what-if .stepper-input")].slice(0, 2).map((x) => x.value)`);
      if (shown[0] !== "−2.5%" || shown[1] !== "450%") c.fail(`Typed values show as ${shown.join(", ")}`);
      const ok = await c.p.eval<boolean>(`(() => { const h = document.querySelector(".what-if"); h?.scrollIntoView({ block: "start" }); scrollBy(0, -90); return !!h; })()`);
      if (!ok) c.fail("No What if card");
      await sleep(400);
    },
  },
  {
    id: "fin-whatif-start", name: "Finance → Projection, what if from another starting value", hash: "#finance/projection", finance: true,
    steps: async (c) => {
      const type = (v: string) => c.p.eval<string>(`(() => {
        const el = document.querySelector("#what-start");
        if (!el) return "missing";
        el.focus();
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(v)});
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.blur();
        return "ok";
      })()`);
      if ((await type("250000")) !== "ok") c.fail("No box for the starting value");
      await sleep(300);
      const row = await c.p.eval<string>(`[...document.querySelectorAll(".breakdown dt")].find((x) => x.textContent === "Starting value")?.nextElementSibling?.textContent ?? ""`);
      if (!row.includes("250,000")) c.fail(`The projection starts from "${row}"`);
      const ok = await c.p.eval<boolean>(`(() => { const h = document.querySelector(".what-if"); h?.scrollIntoView({ block: "start" }); scrollBy(0, -90); return !!h; })()`);
      if (!ok) c.fail("No What if card");
      await sleep(400);
    },
  },
  {
    id: "fin-whatif-result", name: "Finance → Projection, what if: tax and the result", hash: "#finance/projection", finance: true,
    steps: async (c) => {
      await c.p.eval(`document.querySelector('button[aria-label="Raise monthly contributions"]')?.click()`);
      await sleep(300);
      const ok = await c.p.eval<boolean>(`(() => { const h = document.querySelector(".what-res"); h?.scrollIntoView({ block: "end" }); scrollBy(0, 120); return !!h; })()`);
      if (!ok) c.fail("No what-if result");
      await sleep(400);
    },
  },
  {
    id: "fin-whatif-chart", name: "Finance → Projection, what if against the plan", hash: "#finance/projection", finance: true,
    steps: async (c) => {
      await c.p.eval(`[...document.querySelectorAll(".what-if button")].find((x) => x.textContent === "Same for all")?.click()`);
      await sleep(300);
      const ok = await c.p.eval<boolean>(`(() => { const h = [...document.querySelectorAll(".fold-title")].find((x) => x.textContent?.startsWith("In 10 years")); h?.closest("section")?.scrollIntoView({ block: "start" }); scrollBy(0, -90); return !!h; })()`);
      if (!ok) c.fail("No chart card");
      await sleep(400);
    },
  },
  {
    id: "fin-market-sheet", name: "Finance → edit the holdings", hash: "#finance/investments/ex-sp500", finance: true,
    steps: async (c) => { await market(c); if (!(await c.p.tap(`button[aria-label="Edit the holdings"]`))) c.fail("No Edit the holdings button"); await sleep(700); },
  },
];
