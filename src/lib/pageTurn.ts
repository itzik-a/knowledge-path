/* Turning pages in the readers (PLAN.md §69): by key, tap or wheel (`turn`), or by a finger the page follows, with the
   paper's curl (src/lib/curl.ts) when it's on. The reader says which pages there are (`has`), makes the copies to turn
   (`prepare`; null: no curl this time) and changes the page (`commit`), which happens at once: the curl plays over it.
   No curl when it's off (the Aa panel, the PDF reader's menu) or the system asks for less motion: a swipe then turns the
   page as the finger lifts. */
import { useEffect, useRef, type RefObject, type TouchEvent } from "react";
import { Curl, type CurlSetup } from "./curl";
import { getReading } from "./reading";

export type Dir = 1 | -1;

export interface PageTurnOptions {
  /** the element the copies are in, over the page */
  stage: RefObject<HTMLElement | null>;
  rtl: boolean;
  has: (dir: Dir) => boolean;
  prepare: (dir: Dir) => CurlSetup | null;
  commit: (dir: Dir) => void;
  /** whether a finger may turn the page now (nothing selected, the page not zoomed so that it pans) */
  free: () => boolean;
  /** the curl is over, the stage free again */
  done?: () => void;
}

export const curls = () => getReading().turn === "curl" && document.visibilityState === "visible" && !matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Zoomed in with two fingers: one finger then moves about the page. */
const pinched = () => (window.visualViewport?.scale ?? 1) > 1.02;

export function usePageTurn(options: PageTurnOptions) {
  const o = useRef(options);
  o.current = options;
  const api = useRef<ReturnType<typeof make> | null>(null);
  api.current ??= make(o);
  // the reader closes
  useEffect(() => { const a = api.current!; return () => a.stop(); }, []);
  return api.current;
}

function make(o: RefObject<PageTurnOptions>) {
  let curl: Curl | null = null;
  let swipedAt = 0;
  let finger: { x: number; y: number; dir: Dir | 0; at: number; t: number; v: number; curl: Curl | null } | null = null;

  const start = (dir: Dir): Curl | null => {
    const stage = o.current.stage.current;
    const s = stage && curls() ? o.current.prepare(dir) : null;
    if (!s) return null;
    const c: Curl = new Curl(stage!, s, () => { if (curl === c) curl = null; o.current.done?.(); });
    return (curl = c);
  };
  /** Ends a turn that's still going, at the page it was going to. */
  const stop = () => curl?.end();
  const turn = (dir: Dir, quick = false) => {
    finger = null;
    stop();
    if (!o.current.has(dir)) return;
    const c = quick ? null : start(dir);
    o.current.commit(dir);
    c?.run(true);
  };
  const letGo = (turned: boolean) => {
    const f = finger;
    finger = null;
    if (!f?.dir) return;
    swipedAt = Date.now();
    if (turned) o.current.commit(f.dir);
    f.curl?.run(turned);
  };

  return {
    turn, stop,
    busy: () => !!curl,
    /** A swipe just ended: the click that may follow isn't a tap. */
    swiped: () => Date.now() - swipedAt < 400,
    touch: {
      onTouchStart(e: TouchEvent) {
        if (finger?.dir) letGo(false);
        finger = null;
        if (e.touches.length !== 1 || pinched() || !o.current.free()) return;
        finger = { x: e.touches[0].clientX, y: e.touches[0].clientY, dir: 0, at: 0, t: e.timeStamp, v: 0, curl: null };
      },
      onTouchMove(e: TouchEvent) {
        const f = finger;
        if (!f) return;
        if (e.touches.length !== 1) { letGo(false); return; }
        const { clientX: x, clientY: y } = e.touches[0];
        const dx = x - f.x, dy = y - f.y;
        if (!f.dir) {
          if (Math.hypot(dx, dy) < 10) return;
          const dir: Dir = (dx < 0) !== o.current.rtl ? 1 : -1;
          // up or down, a selection being made, or no page that way: not a turn
          if (Math.abs(dx) < Math.abs(dy) * 1.2 || !o.current.free() || !o.current.has(dir)) { finger = null; return; }
          stop();
          f.dir = dir;
          f.curl = start(dir);
          // the page lifts from where the finger is now, without a jump
          f.x = x; f.y = y;
        }
        const along = x - f.x, dt = e.timeStamp - f.t;
        if (dt > 0) { f.v = f.v * 0.4 + ((along - f.at) / dt) * 0.6; f.at = along; f.t = e.timeStamp; }
        if (f.curl) { const r = o.current.stage.current!.getBoundingClientRect(); f.curl.drag(x - r.left, y - r.top); }
      },
      onTouchEnd(e: TouchEvent) {
        const f = finger;
        if (!f?.dir) { finger = null; return; }
        // far enough, or a flick; not when the finger was on its way back
        const ahead = (f.dir > 0) !== o.current.rtl ? -1 : 1;
        const far = f.at * ahead, v = e.timeStamp - f.t > 80 ? 0 : f.v * ahead;
        letGo(v > -0.2 && (far > 40 || (far > 8 && v > 0.3)));
      },
      onTouchCancel() { letGo(false); },
    },
  };
}
