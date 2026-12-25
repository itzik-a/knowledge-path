/* A list row with quick actions behind it (PLAN.md §60): swiped right it shows the `lead` button, swiped left the
   `trail` ones. A finger or the Pencil: a short swipe leaves them open, a long one runs the side's main action (the
   outermost button). A trackpad's two-finger sideways scroll (or Shift and the wheel) opens and closes them, and never
   runs anything; the browser's own Back swipe is held off while it's over a row. The rules are src/lib/swipe.ts.
   One row is open at a time; a press elsewhere, a scroll or Esc closes it, and that press opens nothing. The row
   itself (`.item-row`, the child) moves by its style, not through React, so it keeps up with the finger. */
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { swallowClick } from "../lib/backdrop";
import { atEdge, axisOf, clampX, GAP, newPush, PUSH, QUIET, runAt, settle, settleWheel, sideOf, SLOP, tailOf, TILE, type Side, type Tail } from "../lib/swipe";
import { Menu, type MenuItem } from "./ui";

export interface SwipeAct {
  label: string;
  icon: ReactNode;
  tone: "accent" | "quiet" | "mid" | "danger";
  run?: () => void;
  /** opens a menu instead */
  menu?: (MenuItem | "-" | false | null | undefined)[];
}
/** The buttons of each side, from left to right; asked for only when a row is swiped. */
export interface SwipeActs { lead: SwipeAct[]; trail: SwipeAct[] }

/** the open row, and the click its closing press is about to make */
let openRow: { close: () => void } | null = null;
let letGo: (() => void) | null = null;

const main = (acts: SwipeActs, side: Side) => (side === "lead" ? acts.lead[0] : acts.trail[acts.trail.length - 1]);

export function SwipeRow({ acts, children }: { acts: () => SwipeActs; children: ReactNode }) {
  const li = useRef<HTMLLIElement>(null);
  /** the side whose buttons are there (also while the row moves) */
  const [side, setSide] = useState<Side | null>(null);
  const [open, setOpen] = useState(false);
  const at = useRef<{ x: number; side: Side | null }>({ x: 0, side: null });
  const finger = useRef<{ id: number; x0: number; y0: number; base: number; locked: boolean; v: number; x: number; t: number } | null>(null);
  // the trackpad: one gesture is its scroll events until the row is open or closed (then `tail`: what comes after is
  // momentum, until a new push) or they stop for a moment. `d`, `t`: the last event
  const pad = useRef<{ dx: number; dy: number; base: number; axis: "x" | "y" | null; tail: Tail | null; slop: number; d: number; t: number; timer: number } | null>(null);
  const swiped = useRef(0); // when the last swipe ended: a click right after it isn't a tap
  const gone = useRef(0);
  const me = useRef({ close: () => {}, wheel: (_e: WheelEvent) => {} });

  const place = (x: number, slide: boolean) => {
    const el = li.current, row = el?.querySelector<HTMLElement>(":scope > .item-row");
    if (!el || !row) return;
    at.current.x = x;
    el.toggleAttribute("data-slide", slide);
    row.style.transform = x ? `translateX(${x}px)` : "";
    el.style.setProperty("--swiped", `${Math.abs(x)}px`);
  };
  const full = (on: boolean) => li.current?.toggleAttribute("data-full", on);
  const buttonsOf = (s: Side) => acts()[s].length * TILE;

  const show = (s: Side) => {
    clearTimeout(gone.current);
    if (openRow !== me.current) { openRow?.close(); openRow = me.current; }
    at.current.side = s;
    setSide(s);
  };
  const landed = () => { const g = pad.current; if (g?.axis === "x") g.tail ??= tailOf(g.d, g.t); };
  const close = () => {
    const had = li.current?.querySelector(".swipe-acts")?.contains(document.activeElement);
    if (openRow === me.current) openRow = null;
    finger.current = null;
    landed(); // the rest of a scroll's momentum doesn't open the row again
    setOpen(false);
    full(false);
    place(0, true);
    if (had) li.current?.querySelector<HTMLElement>(":scope > .item-row")?.focus({ preventScroll: true });
    clearTimeout(gone.current);
    gone.current = window.setTimeout(() => { at.current.side = null; setSide(null); li.current?.removeAttribute("data-slide"); }, 220);
  };
  me.current.close = close;
  const rest = (s: Side) => { full(false); place((s === "lead" ? 1 : -1) * buttonsOf(s), true); setOpen(true); };
  const run = (a: SwipeAct) => { close(); a.run?.(); };

  // the menu's list is a portal: its events come here through React, and aren't the row's
  const mine = (e: { target: EventTarget }) => !!li.current?.contains(e.target as Node);

  me.current.wheel = (e: WheelEvent) => {
    if (e.ctrlKey || !mine({ target: e.target! })) return; // a pinch
    const unit = e.deltaMode === 1 ? 16 : 1, dx = -e.deltaX * unit, dy = -e.deltaY * unit;
    const hold = () => { if (e.cancelable) e.preventDefault(); };
    const last = pad.current, sideways = Math.abs(dx) > Math.abs(dy);
    let slop = 6, from = 0;
    if (last) {
      clearTimeout(last.timer);
      // the next push, though the last gesture's events haven't stopped
      if (last.tail ? sideways && newPush(last.tail, dx, e.timeStamp) : last.axis === "y" && e.timeStamp - last.t > GAP) {
        if (last.tail) { slop = PUSH; from = Math.sign(dx) * Math.max(0, last.tail.back - Math.abs(dx)); }
        pad.current = null;
      }
    }
    const g = (pad.current ??= { dx: from, dy: 0, base: at.current.x, axis: null, tail: null, slop, d: 0, t: 0, timer: 0 });
    g.d = dx; g.t = e.timeStamp;
    g.timer = window.setTimeout(() => {
      pad.current = null;
      const s = at.current.side;
      if (g.axis !== "x" || g.tail || !s || finger.current) return;
      if (settleWheel(at.current.x, buttonsOf(s)) === "open") rest(s); else close();
    }, QUIET);
    if (g.tail) { if (sideways) hold(); return; }
    if (g.axis === "y") return;
    g.dx += dx; g.dy += dy;
    if (!g.axis) {
      g.axis = axisOf(g.dx, g.dy, g.slop);
      // the browser takes a sideways scroll as Back from its first event, so that one is stopped too
      if (!g.axis) { if (sideways) hold(); return; }
      if (g.axis === "y") return;
      show(g.base ? at.current.side! : sideOf(g.dx));
    }
    hold();
    const s = at.current.side!, max = buttonsOf(s);
    // held to where the row can be, so turning back moves it at once
    g.dx = clampX(g.base + g.dx, s, max) - g.base;
    const x = g.base + g.dx;
    // there: open or closed now, not once the momentum is over
    if (Math.abs(x) >= max) { landed(); rest(s); } else if (!x) close(); else place(x, false);
  };
  useEffect(() => {
    const el = li.current!;
    const wheel = (e: WheelEvent) => me.current.wheel(e);
    el.addEventListener("wheel", wheel, { passive: false }); // React's own is passive
    return () => { el.removeEventListener("wheel", wheel); if (pad.current) clearTimeout(pad.current.timer); };
  }, []);

  useEffect(() => () => { clearTimeout(gone.current); if (openRow === me.current) openRow = null; }, []);

  useEffect(() => {
    if (!open) return;
    const menuOpen = () => !!li.current?.querySelector('[aria-expanded="true"]');
    const inMenu = (t: EventTarget | null) => t instanceof Element && !!t.closest(".menu-list");
    // before the menu's own listener (capture): it swallows the click of a press that closes it
    const press = (e: Event) => {
      if (li.current?.contains(e.target as Node) || inMenu(e.target)) return;
      if (!menuOpen()) letGo = swallowClick();
      me.current.close();
    };
    const scroll = (e: Event) => { if (!inMenu(e.target)) me.current.close(); };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || menuOpen()) return;
      e.preventDefault(); e.stopPropagation();
      me.current.close();
    };
    document.addEventListener("pointerdown", press, true);
    window.addEventListener("scroll", scroll, true);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", press, true); window.removeEventListener("scroll", scroll, true); document.removeEventListener("keydown", key, true); };
  }, [open]);

  const down = (e: PointerEvent) => {
    if (e.pointerType === "mouse" || !e.isPrimary || !mine(e) || atEdge(e.clientX, window.innerWidth)) return;
    finger.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: at.current.x, locked: false, v: 0, x: e.clientX, t: e.timeStamp };
  };
  const move = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || e.pointerId !== f.id) return;
    if (!f.locked) {
      const dx = e.clientX - f.x0, axis = axisOf(dx, e.clientY - f.y0);
      if (!axis) return;
      if (axis === "y") { finger.current = null; return; }
      f.locked = true;
      f.x0 += Math.sign(dx) * SLOP; // the row starts from where it is, not a jump ahead
      letGo?.(); letGo = null; // a swipe makes no click: the next tap (on a button here) is a real one
      show(f.base ? at.current.side! : sideOf(dx));
    }
    const dt = e.timeStamp - f.t;
    if (dt > 0) f.v = f.v * 0.4 + ((e.clientX - f.x) / dt) * 0.6;
    f.x = e.clientX; f.t = e.timeStamp;
    const s = at.current.side!, row = li.current!.offsetWidth;
    const x = clampX(f.base + e.clientX - f.x0, s, row);
    place(x, false);
    full(Math.abs(x) >= runAt(buttonsOf(s), row));
  };
  const up = (e: PointerEvent) => {
    const f = finger.current;
    if (!f || e.pointerId !== f.id) return;
    finger.current = null;
    if (!f.locked) return;
    swiped.current = performance.now();
    const s = at.current.side!;
    const to = settle({ x: at.current.x, v: e.timeStamp - f.t > 80 ? 0 : f.v, side: s, buttons: buttonsOf(s), row: li.current!.offsetWidth });
    if (to === "run") run(main(acts(), s));
    else if (to === "open") rest(s);
    else close();
  };
  // the system took the touch over (a scroll, a call): back to how it was
  const cancel = () => {
    const f = finger.current;
    finger.current = null;
    if (f?.locked) { if (f.base) rest(at.current.side!); else close(); }
  };
  // a tap on an open row closes it, and one that ends a swipe is no tap
  const click = (e: MouseEvent) => {
    if (!mine(e) || (e.target as Element).closest(".swipe-acts")) return;
    if (!open && performance.now() - swiped.current > 350) return;
    e.preventDefault(); e.stopPropagation();
    if (open) close();
  };

  const shown = side && acts()[side];
  return (
    <li ref={li} className={`swipe${side ? " swiping" : ""}`} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel} onClickCapture={click}>
      {children}
      {shown && (
        <div className={`swipe-acts ${side}`} role="group" aria-label="Quick actions">
          {shown.map((a) => {
            const cls = `swipe-btn ${a.tone}`, face = <><span aria-hidden="true">{a.icon}</span><span>{a.label}</span></>;
            return a.menu
              ? <Menu key={a.label} label={a.label} lift className="swipe-act" button={{ className: cls, face }}
                items={a.menu.map((it) => (it && it !== "-" ? { ...it, run: () => { close(); it.run(); } } : it))} />
              : <button key={a.label} type="button" className={`${cls} swipe-act${a === main({ lead: shown, trail: shown }, side) ? " main-act" : ""}`} onClick={() => run(a)}>{face}</button>;
          })}
        </div>
      )}
    </li>
  );
}
