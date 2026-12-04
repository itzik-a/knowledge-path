/* Where the keyboard's floating bar (components/editor/Toolbar.tsx) has put its bottom edge, in the page's fixed
   coordinates (what its translateY is measured in), or null while it isn't shown. DocPage's floating Done sits on the
   same line from this rather than measuring the bar: on iOS, with the keyboard up and the page scrolling, a fixed
   element's getBoundingClientRect comes out in other coordinates than its transform, and Done jumped up the screen.
   Kept out of the editor's chunk, which loads on first use. */
let bottom: number | null = null;
const subs = new Set<() => void>();

export function setKbBarBottom(y: number | null) {
  if (y === bottom) return;
  bottom = y;
  for (const f of subs) f();
}
export const kbBarBottom = () => bottom;
export function onKbBar(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}

/* Is the on-screen keyboard up? The visible height well short (150px) of the tallest seen in this orientation since
   the app started (`watchViewport` from main.tsx: at start the keyboard is down). Watching only while an editor had
   focus missed the full height on iOS, so the bar took the keyboard for down and sat on the tab bar above it. The
   orientation is the screen's (a keyboard on an iPad in portrait leaves the window wider than tall). */
const tallest: Record<string, number> = {};
function orientation(): string {
  const t = typeof screen !== "undefined" ? screen.orientation?.type : undefined;
  if (t) return t.startsWith("landscape") ? "landscape" : "portrait";
  const o = (window as { orientation?: number }).orientation;
  if (typeof o === "number") return Math.abs(o) === 90 ? "landscape" : "portrait";
  return window.innerWidth > window.innerHeight ? "landscape" : "portrait";
}
function seeViewport(): number {
  const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const k = orientation();
  tallest[k] = Math.max(tallest[k] ?? 0, h);
  return h;
}
export function keyboardUp(): boolean {
  const h = seeViewport();
  return (tallest[orientation()] ?? h) - h > 150;
}
export function watchViewport() {
  seeViewport();
  window.visualViewport?.addEventListener("resize", seeViewport);
  window.addEventListener("resize", seeViewport);
}

/* The reading-aloud dock (components/Listen.tsx) sits at the bottom too: while it shows, the keyboard's bar and the
   floating Done go above it rather than over it (they covered its close button). Its top edge, or null while it's not
   there or the on-screen keyboard is up (then it's hidden: on iOS it would be behind the keyboard anyway). */
export function listenDockTop(): number | null {
  if (document.documentElement.classList.contains("kb-up")) return null;
  const d = document.querySelector<HTMLElement>(".listen-dock");
  return d ? d.getBoundingClientRect().top : null;
}
/** Call `f` when the dock comes or goes (ListenDock sets `listening` on <html>). */
export function onListenDock(f: () => void): () => void {
  let was = document.documentElement.classList.contains("listening");
  const o = new MutationObserver(() => {
    const now = document.documentElement.classList.contains("listening");
    if (now !== was) { was = now; f(); }
  });
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  return () => o.disconnect();
}
