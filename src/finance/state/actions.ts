/* Every change to the app state goes through here. Each edit stamps the item's `updatedAt`, which sync merges by; what
   the app adds by itself (a recurring item's payment, a loan's, the day's dollar rate) never counts as newer than an edit.
   Deletes are soft (`deletedAt`) with an Undo toast. Editing an example makes it yours (drops `example`). */
import { addMonths, dateStr, monthDiff, monthEnd, monthOf, todayStr } from "../lib/dates";
import { showToast } from "../lib/toast";
import { uid } from "../lib/uid";
import { schedule } from "../lib/loan";
import type { AppState, Category, Grant, Loan, Recurring, Settings, Snapshot, Source, Txn } from "../types";
import { getState, update } from "./store";

type Item = { id: string; updatedAt: number; deletedAt?: number; example?: boolean };
type ListKey = "sources" | "snapshots" | "txns" | "categories" | "recurring" | "loans";

const live = <T extends { deletedAt?: number }>(xs: T[]) => xs.filter((x) => !x.deletedAt);
export const liveSources = (s: AppState) => live(s.sources);
export const liveCategories = (s: AppState) => live(s.categories);
export const liveTxns = (s: AppState) => live(s.txns);
export const liveRecurring = (s: AppState) => live(s.recurring);
export const liveLoans = (s: AppState) => live(s.loans);
export const liveSnapshots = (s: AppState) => live(s.snapshots).filter((x) => s.sources.some((src) => src.id === x.sourceId && !src.deletedAt));

function edit<K extends ListKey>(key: K, id: string, fn: (x: AppState[K][number]) => void) {
  update((d) => {
    const x = (d[key] as Item[]).find((i) => i.id === id) as AppState[K][number] | undefined;
    if (x) { fn(x); delete (x as Item).example; x.updatedAt = Date.now(); }
  });
}

function softDelete<K extends ListKey>(key: K, id: string, label: string) {
  update((d) => {
    const x = (d[key] as Item[]).find((i) => i.id === id);
    if (x) { x.deletedAt = Date.now(); x.updatedAt = x.deletedAt; }
  });
  showToast(`Removed ${label}`, {
    label: "Undo",
    run: () => update((d) => {
      const x = (d[key] as Item[]).find((i) => i.id === id);
      if (x) { delete x.deletedAt; x.updatedAt = Date.now(); }
    }),
  });
}

// ── sources ───────────────────────────────────────────────────

/** The lowest colour slot no live source uses (8 = past the palette: drawn grey, folded into "Other"). */
function freeColor(s: AppState) {
  const used = new Set(liveSources(s).map((x) => x.color));
  for (let i = 0; i < 8; i++) if (!used.has(i)) return i;
  return 8;
}

export type SourceInput = Omit<Source, "id" | "updatedAt" | "color" | "example" | "deletedAt">;

export function addSource(s: SourceInput, balance?: number) {
  const id = uid();
  update((d) => {
    d.sources.push({ ...s, name: s.name.trim() || "Untitled", id, color: freeColor(d), updatedAt: Date.now() });
    if (balance != null && !Number.isNaN(balance)) d.snapshots.push({ id: uid(), sourceId: id, date: todayStr(), balance, updatedAt: Date.now() });
  });
  return id;
}

export const editSource = (id: string, fn: (s: Source) => void) => edit("sources", id, fn);

/** Count a source in the totals, or leave it out. */
export const setCounted = (id: string, on: boolean) => editSource(id, (s) => { if (on) delete s.excluded; else s.excluded = true; });

export function deleteSource(id: string) {
  const s = getState().sources.find((x) => x.id === id);
  if (s) softDelete("sources", id, s.name);
}

// ── RSU grants ────────────────────────────────────────────────

export type GrantInput = Omit<Grant, "id">;

/** Add a grant to an RSU source, or replace one (same id). */
export function saveGrant(sourceId: string, g: GrantInput, id = uid()) {
  editSource(sourceId, (s) => {
    const gs = s.grants ?? [];
    const i = gs.findIndex((x) => x.id === id);
    const next = { ...g, id };
    s.grants = i >= 0 ? gs.map((x, j) => (j === i ? next : x)) : [...gs, next];
  });
  return id;
}

export function deleteGrant(sourceId: string, id: string) {
  const src = getState().sources.find((x) => x.id === sourceId);
  const g = src?.grants?.find((x) => x.id === id);
  if (!g) return;
  const at = src!.grants!.indexOf(g);
  editSource(sourceId, (s) => { s.grants = (s.grants ?? []).filter((x) => x.id !== id); });
  showToast(`Removed the ${g.symbol} grant`, {
    label: "Undo",
    run: () => editSource(sourceId, (s) => { const gs = [...(s.grants ?? [])]; gs.splice(at, 0, g); s.grants = gs; }),
  });
}

/** Set how many shares of a batch were sold. */
export function setVestSold(sourceId: string, grantId: string, date: string, sold: number) {
  editSource(sourceId, (s) => {
    const v = s.grants?.find((g) => g.id === grantId)?.vests.find((x) => x.date === date);
    if (!v) return;
    if (sold > 0) v.sold = Math.min(sold, v.shares); else delete v.sold;
  });
}

// ── snapshots ─────────────────────────────────────────────────

/** Record a balance; one per source per date (a second one on the same date replaces it). */
export function addSnapshot(sourceId: string, date: string, balance: number) {
  update((d) => {
    const same = d.snapshots.find((x) => x.sourceId === sourceId && x.date === date && !x.deletedAt);
    if (same) { same.balance = balance; delete same.example; same.updatedAt = Date.now(); }
    else d.snapshots.push({ id: uid(), sourceId, date, balance, updatedAt: Date.now() });
  });
}

export const editSnapshot = (id: string, fn: (s: Snapshot) => void) => edit("snapshots", id, fn);
export const deleteSnapshot = (id: string) => softDelete("snapshots", id, "the balance");

// ── transactions ──────────────────────────────────────────────

export type TxnInput = Omit<Txn, "id" | "updatedAt" | "example" | "deletedAt" | "recurringId" | "plan" | "loanId" | "interest" | "dropped">;

export function addTxn(t: TxnInput) {
  const id = uid();
  update((d) => { d.txns.push({ ...t, note: t.note?.trim() || undefined, id, updatedAt: Date.now() }); });
  return id;
}

export const editTxn = (id: string, fn: (t: Txn) => void) => edit("txns", id, fn);
export const deleteTxn = (id: string) => softDelete("txns", id, "the transaction");

// ── purchases in payments ─────────────────────────────────────

/** A total split into `parts` amounts, to the agora / cent; what doesn't divide evenly goes on the first. */
export function splitAmount(total: number, parts: number): number[] {
  const cents = Math.round(total * 100);
  const each = Math.floor(cents / parts);
  return Array.from({ length: parts }, (_, i) => (i === 0 ? cents - each * (parts - 1) : each) / 100);
}

/** The date of payment i (0 = the first): the first one's day of the month, or that month's last day. */
export function planDate(first: string, i: number): string {
  const ym = addMonths(monthOf(first), i);
  const date = `${ym}-${first.slice(8, 10)}`;
  const end = monthEnd(ym);
  return date > end ? end : date;
}

/** The first payment's date of a purchase (from its first payment, or worked back from this one). */
export function planFirstDate(s: AppState, t: Txn): string {
  if (!t.plan) return t.date;
  const first = s.txns.find((x) => x.id === `p_${t.plan!.id}_1`);
  return first?.date ?? planDate(t.date, 1 - t.plan.part);
}

export type PlanInput = Omit<TxnInput, "amount" | "date" | "plan"> & { total: number; parts: number; first: string };

/** Save a purchase paid in monthly payments: one transaction per payment, id `p_<plan id>_<n>`, so two devices
    write the same ones. Saving again rewrites every payment and removes those past a smaller count (one payment
    leaves a plain transaction). `replace`: a plain transaction being turned into payments, removed. */
export function savePlan(p: PlanInput, planId = uid(), replace?: string) {
  const { total, parts, first, ...base } = p;
  const amounts = splitAmount(total, parts);
  update((d) => {
    const now = Date.now();
    for (let i = 0; i < parts; i++) {
      const id = `p_${planId}_${i + 1}`;
      const t: Txn = { ...base, note: base.note?.trim() || undefined, id, date: planDate(first, i), amount: amounts[i], updatedAt: now };
      if (parts > 1) t.plan = { id: planId, part: i + 1, parts, total };
      const at = d.txns.findIndex((x) => x.id === id);
      if (at >= 0) d.txns[at] = t; else d.txns.push(t);
    }
    for (const x of d.txns) {
      if ((x.plan?.id === planId && x.plan.part > parts && !x.deletedAt) || (replace && x.id === replace)) { x.deletedAt = now; x.updatedAt = now; }
    }
  });
}

/** Remove every payment of a purchase, with one Undo. */
export function deletePlan(planId: string) {
  const ids = getState().txns.filter((t) => t.plan?.id === planId && !t.deletedAt).map((t) => t.id);
  update((d) => {
    const now = Date.now();
    for (const x of d.txns) if (ids.includes(x.id)) { x.deletedAt = now; x.updatedAt = now; }
  });
  showToast(`Removed the purchase (${ids.length} payments)`, {
    label: "Undo",
    run: () => update((d) => {
      const now = Date.now();
      for (const x of d.txns) if (ids.includes(x.id)) { delete x.deletedAt; x.updatedAt = now; }
    }),
  });
}

// ── categories ────────────────────────────────────────────────

export function addCategory(c: Pick<Category, "name" | "kind" | "emoji">) {
  const id = uid();
  update((d) => { d.categories.push({ ...c, name: c.name.trim() || "Untitled", id, updatedAt: Date.now() }); });
  return id;
}

export const editCategory = (id: string, fn: (c: Category) => void) => edit("categories", id, fn);

export function deleteCategory(id: string) {
  const c = getState().categories.find((x) => x.id === id);
  if (c) softDelete("categories", id, c.name);
}

// ── recurring ─────────────────────────────────────────────────

export type RecurringInput = Omit<Recurring, "id" | "updatedAt" | "example" | "deletedAt">;

export function addRecurring(r: RecurringInput) {
  const id = uid();
  update((d) => { d.recurring.push({ ...r, id, updatedAt: Date.now() }); });
  applyRecurring();
  return id;
}

export function editRecurring(id: string, fn: (r: Recurring) => void) {
  edit("recurring", id, fn);
  applyRecurring();
}

export function deleteRecurring(id: string) {
  softDelete("recurring", id, "the recurring item");
}

const pad = (n: number) => String(n).padStart(2, "0");

/** How many months apart a recurring item's dates are: 1 (monthly), 2 (every other month) … 12 (yearly). */
export const monthsApart = (r: Pick<Recurring, "every" | "months">) => r.every === "year" ? 12 : Math.min(12, Math.max(1, Math.round(r.months ?? 1)));

/** "Every month", "Every 2 months", "Every year" */
export const everyLabel = (r: Pick<Recurring, "every" | "months">) => {
  const n = monthsApart(r);
  return r.every === "year" ? "Every year" : n === 1 ? "Every month" : `Every ${n} months`;
};

/** Every date a recurring item was due on, from its start up to today (or its end). */
export function dueDates(r: Recurring, today = todayStr()): { key: string; date: string }[] {
  const last = r.end && r.end < today ? r.end : today;
  const out: { key: string; date: string }[] = [];
  const day = pad(Math.min(28, Math.max(1, r.day)));
  if (r.every === "month") {
    const first = monthOf(r.start);
    const n = monthDiff(first, monthOf(last));
    for (let i = 0; i <= n; i += monthsApart(r)) {
      const ym = addMonths(first, i);
      const date = `${ym}-${day}`;
      if (date >= r.start && date <= last) out.push({ key: ym, date });
    }
  } else {
    const m = pad(Math.min(12, Math.max(1, r.month ?? 1)));
    for (let y = Number(r.start.slice(0, 4)); y <= Number(last.slice(0, 4)); y++) {
      const date = `${y}-${m}-${day}`;
      if (date >= r.start && date <= last) out.push({ key: String(y), date });
    }
  }
  return out;
}

/** The first date after today a recurring item is due on; none once it has ended. */
export function nextDue(r: Recurring, today = todayStr()): string | undefined {
  const day = pad(Math.min(28, Math.max(1, r.day)));
  const from = r.start > today ? r.start : today;
  const step = monthsApart(r);
  for (let i = 0; i < 14; i++) {
    const ym = addMonths(monthOf(from), i);
    if (r.every === "year" && Number(ym.slice(5, 7)) !== Math.min(12, Math.max(1, r.month ?? 1))) continue;
    if (r.every === "month" && monthDiff(monthOf(r.start), ym) % step !== 0) continue;
    const date = `${ym}-${day}`;
    if (date > today && date >= r.start) return r.end && date > r.end ? undefined : date;
  }
  return undefined;
}

/** The dates a recurring item is due on within a month ("YYYY-MM"), after `after` (a date) when given. */
export const dueIn = (r: Recurring, ym: string, after = "") =>
  dueDates(r, monthEnd(ym)).filter((x) => x.date.startsWith(ym) && x.date > after).map((x) => x.date);

/** The stamp of a transaction a recurring item adds: below 1, so an edit or a removal wins over it in every merge, and
    higher the newer the item it's from, so of two devices' the one that knew the item's last change wins. Until
    2026-12-25 it was the time it was added: Finance opened on a device that hadn't synced yet put a payment corrected
    or removed on another one back. */
const addedBy = (r: Recurring) => r.updatedAt / 1e13;

/** Add the transactions recurring items are due for. Ids are fixed (`r_<id>_<period>`), so two devices
    add the same ones, and a deleted one stays deleted. Called on start, after sync and after edits. */
export function applyRecurring(today = todayStr()) {
  const s = getState();
  const have = new Map(s.txns.filter((t) => t.recurringId).map((t) => [t.id, t]));
  const put: Txn[] = [];
  for (const r of s.recurring) {
    const stamp = addedBy(r), changed = dateStr(new Date(r.updatedAt));
    // it came due after the item's last change, but a device that didn't know of that added it from what the item was
    const stale = (t: Txn) => t.updatedAt < stamp && t.date > changed;
    const due = new Map((r.deletedAt ? [] : dueDates(r, today)).map(({ key, date }) => [`r_${r.id}_${key}`, date]));
    for (const [id, date] of due) {
      const was = have.get(id);
      if (was && !stale(was)) continue;
      put.push({
        id, kind: r.kind, date, amount: r.amount, currency: r.currency, categoryId: r.categoryId, sourceId: r.sourceId,
        note: r.note, recurringId: r.id, ...(r.example ? { example: true } : {}), updatedAt: stamp,
      });
    }
    for (const t of have.values()) {
      if (t.recurringId === r.id && !t.deletedAt && !due.has(t.id) && t.date <= today && stale(t)) put.push({ ...t, deletedAt: r.updatedAt, updatedAt: stamp });
    }
  }
  if (put.length) {
    update((d) => {
      for (const t of put) { const at = d.txns.findIndex((x) => x.id === t.id); if (at < 0) d.txns.push(t); else d.txns[at] = t; }
    });
  }
  applyLoans(today);
}

// ── loans ─────────────────────────────────────────────────────

export type LoanInput = Omit<Loan, "id" | "updatedAt" | "deletedAt">;

export function addLoan(l: LoanInput) {
  const id = uid();
  update((d) => { d.loans.push({ ...l, name: l.name.trim() || "Loan", note: l.note?.trim() || undefined, id, updatedAt: Date.now() }); });
  applyLoans();
  return id;
}

export function editLoan(id: string, fn: (l: Loan) => void) {
  edit("loans", id, fn);
  applyLoans();
}

/** Remove a loan and the payments it added, with one Undo. */
export function deleteLoan(id: string) {
  const s = getState();
  const name = s.loans.find((l) => l.id === id)?.name ?? "the loan";
  const ids = s.txns.filter((t) => t.loanId === id && !t.deletedAt).map((t) => t.id);
  update((d) => {
    const now = Date.now();
    const l = d.loans.find((x) => x.id === id);
    if (l) { l.deletedAt = now; l.updatedAt = now; }
    for (const t of d.txns) if (ids.includes(t.id)) { t.deletedAt = now; t.updatedAt = now; }
  });
  showToast(`Removed ${name}`, {
    label: "Undo",
    run: () => update((d) => {
      const now = Date.now();
      const l = d.loans.find((x) => x.id === id);
      if (l) { delete l.deletedAt; l.updatedAt = now; }
      for (const t of d.txns) if (ids.includes(t.id)) { delete t.deletedAt; t.updatedAt = now; }
    }),
  });
}

/** Record a balance from a statement: what was left after that month's payment (replaces one for the same month). */
export function setLoanBalance(id: string, month: string, balance: number) {
  editLoan(id, (l) => { l.balances = [...(l.balances ?? []).filter((b) => b.month !== month), { month, balance }].sort((a, b) => (a.month < b.month ? -1 : 1)); });
}

export function deleteLoanBalance(id: string, month: string) {
  editLoan(id, (l) => { l.balances = (l.balances ?? []).filter((b) => b.month !== month); if (!l.balances.length) delete l.balances; });
}

/** The prime rate from a month on (replaces a change in the same month). Every prime loan follows. */
export function setPrime(from: string, pct: number) {
  setSettings((x) => { x.prime = [...(x.prime ?? []).filter((p) => p.from !== from), { from, pct }].sort((a, b) => (a.from < b.from ? -1 : 1)); });
  applyLoans();
}

export function deletePrime(from: string) {
  setSettings((x) => { x.prime = (x.prime ?? []).filter((p) => p.from !== from); });
  applyLoans();
}

/** Keep each loan's payments in Cash flow in step with its schedule: every payment due by today, from the loan's
    `addFrom` month, is an expense with the id `l_<loan id>_<YYYY-MM>` (so two devices write the same ones), updated
    when the schedule changes (a new prime rate, a statement, an edit) and removed when it no longer has that month
    (`dropped`: it's back when the schedule has it again).
    They're stamped 0: every device works them out again after each merge, and a payment removed from Cash flow by hand
    stays removed, also when another device adds it before it has synced. Called with applyRecurring() and after loan
    changes. */
export function applyLoans(today = todayStr()) {
  const s = getState();
  const want = new Map<string, Txn>();
  const later = new Set<string>(); // due on a day that hasn't begun here: a device in another time zone may have added it
  for (const l of liveLoans(s)) {
    for (const r of schedule(l, s.settings.prime)) {
      if (r.month < l.addFrom) continue;
      const id = `l_${l.id}_${r.month}`;
      if (r.date > today) { later.add(id); continue; }
      want.set(id, { id, kind: "expense", date: r.date, amount: r.payment, currency: l.currency, categoryId: l.categoryId, note: l.name, loanId: l.id, interest: r.interest, updatedAt: 0 });
    }
  }
  const same = (a: Txn, b: Txn) => a.date === b.date && a.amount === b.amount && a.currency === b.currency && a.categoryId === b.categoryId && a.note === b.note && a.interest === b.interest;
  const have = new Map(s.txns.filter((t) => t.loanId).map((t) => [t.id, t]));
  const gone = (t: Txn) => !!t.loanId && !t.deletedAt && !want.has(t.id) && !later.has(t.id);
  const put = (was: Txn | undefined, t: Txn) => !was || (was.deletedAt ? !!was.dropped : !same(was, t));
  const changes = [...want.values()].some((t) => put(have.get(t.id), t))
    || [...have.values()].some(gone);
  if (!changes) return;
  update((d) => {
    const now = Date.now();
    for (const [id, t] of want) {
      const at = d.txns.findIndex((x) => x.id === id);
      if (at < 0) d.txns.push(t);
      else if (put(d.txns[at], t)) d.txns[at] = t;
    }
    for (const t of d.txns) if (gone(t)) { t.deletedAt = now; t.updatedAt = now; t.dropped = true; }
  });
}

// ── settings ──────────────────────────────────────────────────

export function setSettings(fn: (s: Settings) => void) {
  update((d) => { fn(d.settings); d.settings.updatedAt = Date.now(); });
}

/** The dollar rate: mine (then it's no longer kept fresh), or the day's from the rate service, which isn't a change of
    the settings: it's merged by `rateAt` (lib/merge.ts), so it takes nothing set on another device with it. */
export function setRate(usdIls: number, fromService = false) {
  const rate = Math.round(usdIls * 10_000) / 10_000;
  if (fromService) update((d) => { d.settings.usdIls = rate; d.settings.rateAt = Date.now(); });
  else setSettings((s) => { s.usdIls = rate; s.rateAuto = false; });
}

// ── examples ──────────────────────────────────────────────────

const LISTS: ListKey[] = ["sources", "snapshots", "txns", "categories", "recurring"];

/** Nothing of mine yet: every account, balance, transaction and recurring one is an example or deleted (a loan's payments
    come with it). Connecting such a device to synced data takes that data as it is, with my own categories and loans. */
export const onlyExamples = (s: AppState) =>
  (["sources", "snapshots", "txns", "recurring"] as ListKey[]).every((k) => (s[k] as Item[]).every((x) => x.example || x.deletedAt || (x as Partial<Txn>).loanId));

export const hasExamples = (s: AppState) => LISTS.some((k) => (s[k] as Item[]).some((x) => x.example && !x.deletedAt));

/** Remove every example still untouched (edited ones are yours and stay). */
export function removeExamples() {
  const ids: [ListKey, string][] = [];
  update((d) => {
    const now = Date.now();
    for (const k of LISTS) for (const x of d[k] as Item[]) {
      if (x.example && !x.deletedAt) { x.deletedAt = now; x.updatedAt = now; ids.push([k, x.id]); }
    }
  });
  showToast("Examples removed", {
    label: "Undo",
    run: () => update((d) => {
      const now = Date.now();
      for (const [k, id] of ids) {
        const x = (d[k] as Item[]).find((i) => i.id === id);
        if (x) { delete x.deletedAt; x.updatedAt = now; }
      }
    }),
  });
}
