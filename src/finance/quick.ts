/* A quick expense from the launcher or ⌘K (PLAN.md §28): Finance's side, loaded only then. What the expense view needs
   (whether Finance is locked, the expense categories, recent expenses for the guess), unlocking with the PIN, and
   adding the expense with an Undo. Finance opened from here locks again QUICK_LOCK_MS after the last quick expense
   unless Finance is on screen; the PIN is never kept. */
import "./state/boot";
import type { ExpCategory, PastExpense } from "../../shared/expense.ts";
import { addTxn, editTxn, liveCategories, liveTxns } from "./state/actions";
import { lock, lockState, pinLength, unlock, WrongPin } from "./state/lock";
import { getState } from "./state/store";
import { fmt } from "./lib/money";
import { todayStr } from "./lib/dates";
import type { Currency } from "./types";

export const QUICK_LOCK_MS = 5 * 60_000;

export interface QuickState {
  lock: "none" | "locked" | "open";
  /** how many digits the PIN has, so the field can go on by itself at the last one */
  pinLen: number;
  categories?: ExpCategory[];
  /** expenses, newest first, for the guess (note and category only) */
  past?: PastExpense[];
}

export interface QuickExpense { amount: number; currency: Currency; note: string; categoryId: string; date?: string }

export function quickState(): QuickState {
  const lk = lockState();
  if (lk !== "open") return { lock: lk, pinLen: pinLength() };
  const s = getState();
  const categories = liveCategories(s).filter((c) => c.kind === "expense").map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }));
  const past = liveTxns(s)
    .filter((t) => t.kind === "expense" && t.note && !t.recurringId && !t.loanId && !t.plan)
    .sort((a, b) => (b.date === a.date ? b.updatedAt - a.updatedAt : b.date.localeCompare(a.date)))
    .slice(0, 300)
    .map((t) => ({ note: t.note!, categoryId: t.categoryId }));
  return { lock: "open", pinLen: 0, categories, past };
}

let opened = false;
let relock: ReturnType<typeof setTimeout> | undefined;

/** Lock again a while after the last quick expense, if it was this that opened Finance and Finance isn't on screen. */
function scheduleLock() {
  if (!opened) return;
  clearTimeout(relock);
  relock = setTimeout(function check() {
    if (lockState() !== "open") { opened = false; return; }
    if (document.visibilityState === "visible" && location.hash.startsWith("#finance")) { relock = setTimeout(check, QUICK_LOCK_MS); return; }
    opened = false;
    lock();
  }, QUICK_LOCK_MS);
}

/** Open Finance with the PIN (a wrong one counts, as on Finance's own pad). */
export async function quickUnlock(pin: string): Promise<{ ok: boolean; text?: string; state?: QuickState }> {
  if (lockState() === "open") return { ok: true, state: quickState() };
  try {
    await unlock(pin);
    opened = true;
    scheduleLock();
    return { ok: true, state: quickState() };
  } catch (e) {
    return { ok: false, text: e instanceof WrongPin ? e.message : e instanceof Error ? e.message : "Couldn't unlock Finance" };
  }
}

/** Add it; returns the line to show and the Undo. */
export function quickAdd(e: QuickExpense): { ok: boolean; text: string; undo?: () => void } {
  if (lockState() !== "open") return { ok: false, text: "Finance is locked" };
  if (!(e.amount > 0)) return { ok: false, text: "The amount should be more than 0" };
  const cat = liveCategories(getState()).find((c) => c.id === e.categoryId && c.kind === "expense");
  if (!cat) return { ok: false, text: "Choose a category" };
  const id = addTxn({ kind: "expense", date: e.date || todayStr(), amount: Math.round(e.amount * 100) / 100, currency: e.currency, categoryId: cat.id, note: e.note });
  scheduleLock();
  return {
    ok: true,
    text: `Added ${fmt(e.amount, e.currency, { cents: e.amount % 1 !== 0 })} · ${cat.emoji} ${cat.name}`,
    undo: () => editTxn(id, (t) => { t.deletedAt = Date.now(); }),
  };
}
