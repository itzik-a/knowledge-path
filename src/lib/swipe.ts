/* The rules of a swiped row (components/SwipeRow.tsx, PLAN.md §60), free of the DOM: when a gesture is sideways, how
   far the row may go, and what letting go does. `x` is how far the row has moved: over 0 to the right, which shows the
   buttons on its left ("lead"), under 0 to the left ("trail"). Sides are the screen's, whatever a note's language. */

export type Side = "lead" | "trail";
/** a button's width */
export const TILE = 72;
/** a finger's move before it means anything, in px */
export const SLOP = 10;
/** a touch this near the screen's edge is the system's (back, forward) */
export const EDGE = 20;

export const atEdge = (clientX: number, width: number) => clientX < EDGE || clientX > width - EDGE;

/** Sideways, up and down, or too soon to say. Clearly sideways only: a slanted scroll stays a scroll. */
export function axisOf(dx: number, dy: number, slop = SLOP): "x" | "y" | null {
  const ax = Math.abs(dx), ay = Math.abs(dy);
  if (Math.max(ax, ay) < slop) return null;
  return ax > ay * 1.3 ? "x" : "y";
}

export const sideOf = (dx: number): Side => (dx > 0 ? "lead" : "trail");

/** Where the row may be: a gesture shows one side's buttons and never crosses to the other's. */
export function clampX(x: number, side: Side, max: number): number {
  return side === "lead" ? Math.min(Math.max(x, 0), max) : Math.max(Math.min(x, 0), -max);
}

/** How far a finger goes for the swipe to run the side's main action: well past its buttons, and over half the row. */
export const runAt = (buttons: number, row: number) => Math.max(buttons + 48, Math.min(row * 0.55, 320));

/** What letting go does. `v`: px per ms, over 0 to the right. */
export function settle({ x, v, side, buttons, row }: { x: number; v: number; side: Side; buttons: number; row: number }): "close" | "open" | "run" {
  const far = Math.abs(x), out = side === "lead" ? v : -v;
  if (far >= runAt(buttons, row) && out > -0.2) return "run"; // on its way back: changed their mind
  if (out < -0.3) return "close";
  if (out > 0.3 && far > SLOP) return "open";
  return far > buttons / 2 ? "open" : "close";
}

/** How long a trackpad is quiet before its gesture (its momentum too) is over, in ms. */
export const QUIET = 140;
/** What the end of a trackpad's scroll does: opens or closes, never runs anything (its momentum would). */
export const settleWheel = (x: number, buttons: number): "close" | "open" => (Math.abs(x) > Math.min(buttons / 2, 60) ? "open" : "close");
