/* RSUs (a source of kind "rsu"): grants, each with its vesting batches (a date and a number of shares; a batch is
   mine on its date). Pure: reading pasted vesting dates, what's vested by a date, Section 102's tax estimate.
   The value at today's price is in lib/market.ts (`liveValue`), the same prices as holdings.

   Tax, Section 102 capital-gains track (shares listed on an exchange), as an estimate:
     per share sold at price p, with g = the price at grant (the 30 trading days' average before it, on the grant
     letter): min(p, g) × income tax rate + max(0, p − g) × capital-gains rate.
   That's for a sale from 24 months after the grant (`date102`); before it the whole value is taxed as income.
   No surtax, no social security: an estimate to see roughly what's left. */
import type { Grant, Vest } from "../types";
import { monthDiff, monthOf, todayStr } from "./dates";

export const DEFAULT_INCOME_PCT = 47;
export const DEFAULT_CAPITAL_PCT = 25;

/** Shares of a batch still held (vested or not): its shares less those sold. */
export const heldOf = (v: Vest) => Math.max(0, v.shares - (v.sold ?? 0));

/** The day 24 months after the grant: from it, a 102 sale gets the capital-gains rate on the gain. */
export function date102(granted: string): string {
  const [y, m, d] = granted.split("-").map(Number);
  const last = new Date(y + 2, m, 0).getDate(); // 29 February → 28 February
  return `${y + 2}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/** Estimated tax on one share sold at `price` (from the 102 date), or null without the price at grant. */
export function taxPerShare(g: Grant, price: number): number | null {
  if (!(g.grantPrice && g.grantPrice > 0)) return null;
  const inc = (g.incomePct ?? DEFAULT_INCOME_PCT) / 100, cap = (g.capitalPct ?? DEFAULT_CAPITAL_PCT) / 100;
  return Math.min(price, g.grantPrice) * inc + Math.max(0, price - g.grantPrice) * cap;
}

export interface GrantStatus {
  /** shares vested by `today` and not sold */
  vested: number;
  /** shares still to vest */
  unvested: number;
  sold: number;
  /** the next batch to vest */
  next?: Vest;
  /** the last batch's date */
  last?: string;
}

export function grantStatus(g: Grant, today = todayStr()): GrantStatus {
  let vested = 0, unvested = 0, sold = 0;
  let next: Vest | undefined;
  const vs = [...g.vests].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const v of vs) {
    sold += v.sold ?? 0;
    if (v.date <= today) vested += heldOf(v);
    else { unvested += heldOf(v); if (!next) next = v; }
  }
  return { vested, unvested, sold, next, last: vs[vs.length - 1]?.date };
}

/** Shares vesting each year, held ones only (year → { vested by today, still to vest }), oldest first. */
export function sharesByYear(grants: Grant[], today = todayStr()): { year: string; vested: number; unvested: number }[] {
  const m = new Map<string, { vested: number; unvested: number }>();
  for (const g of grants) for (const v of g.vests) {
    const y = v.date.slice(0, 4);
    const x = m.get(y) ?? { vested: 0, unvested: 0 };
    if (v.date <= today) x.vested += heldOf(v); else x.unvested += heldOf(v);
    m.set(y, x);
  }
  return [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([year, x]) => ({ year, ...x }));
}

/** Future vests as one-off additions for the projection: month index (1 = next month or later this month) →
    shares, at most `months` ahead. */
export function vestMonths(g: Grant, months: number, today = todayStr()): Map<number, number> {
  const out = new Map<number, number>();
  const now = monthOf(today);
  for (const v of g.vests) {
    if (v.date <= today) continue;
    const i = Math.max(1, monthDiff(now, monthOf(v.date)));
    if (i > months) continue;
    out.set(i, (out.get(i) ?? 0) + heldOf(v));
  }
  return out;
}

// ── pasted vesting dates ──────────────────────────────────────

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export type DateOrder = "dmy" | "mdy";

const pad = (n: number) => String(n).padStart(2, "0");
const valid = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate() && y >= 1990 && y <= 2100;
const ymd = (y: number, m: number, d: number) => (valid(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null);
const year4 = (y: number) => (y < 100 ? 2000 + y : y);

/** The first date in a line and where it is: 2027-03-15, 15/03/2027 or 03/15/2027 (by `order`), 15.3.27,
    15-Mar-2027, 15 March 2027, Mar 15, 2027. */
function findDate(line: string, order: DateOrder): { date: string; at: number; len: number } | null {
  let m = /(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(line);
  if (m) { const d = ymd(+m[1], +m[2], +m[3]); return d ? { date: d, at: m.index, len: m[0].length } : null; }
  m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/.exec(line);
  if (m) {
    const a = +m[1], b = +m[2], y = year4(+m[3]);
    const d = order === "dmy" ? ymd(y, b, a) : ymd(y, a, b);
    return d ? { date: d, at: m.index, len: m[0].length } : null;
  }
  m = /(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?[\s-,]+(\d{4}|\d{2})(?!\d)/i.exec(line);
  if (m && MONTHS.includes(m[2].toLowerCase())) {
    const d = ymd(year4(+m[3]), MONTHS.indexOf(m[2].toLowerCase()) + 1, +m[1]);
    return d ? { date: d, at: m.index, len: m[0].length } : null;
  }
  m = /([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i.exec(line);
  if (m && MONTHS.includes(m[1].toLowerCase())) {
    const d = ymd(+m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, +m[2]);
    return d ? { date: d, at: m.index, len: m[0].length } : null;
  }
  return null;
}

/** Which way a pasted list's n/n/yyyy dates go: month first when some first part is over 12 and none of the
    second parts is, else day first (Israeli portals). */
export function guessOrder(text: string): DateOrder {
  let dmy = false, mdy = false;
  for (const m of text.matchAll(/(?<![\d-/.])(\d{1,2})[/.-](\d{1,2})[/.-](?:\d{4}|\d{2})(?!\d)/g)) {
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  return mdy && !dmy ? "mdy" : "dmy";
}

/** Vesting batches from pasted text, a batch a line: a date and a number of shares (the first number after the
    date, else before it; commas in thousands are fine). Lines with no date are skipped quietly (headings); lines
    with a date and no shares are returned in `bad`. Batches on the same date are added together. */
export function parseVests(text: string, order: DateOrder = guessOrder(text)): { vests: Vest[]; bad: string[] } {
  const byDate = new Map<string, number>();
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const d = findDate(line, order);
    if (!d) continue;
    const after = line.slice(d.at + d.len), before = line.slice(0, d.at);
    const num = (s: string) => /(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/.exec(s)?.[1];
    const n = Number((num(after) ?? num(before) ?? "").replace(/,/g, ""));
    if (!(n > 0)) { bad.push(line); continue; }
    byDate.set(d.date, (byDate.get(d.date) ?? 0) + n);
  }
  const vests = [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, shares]) => ({ date, shares }));
  return { vests, bad };
}

// ── selling now or later ──────────────────────────────────────

/** The tax on a sale and what it's made of. `early`: before the 102 date, so all of it is income. */
export interface TaxSplit {
  /** taxed as income: the amount and the tax on it */
  incomeBase: number;
  income: number;
  /** taxed as capital gains: the amount and the tax on it */
  capitalBase: number;
  capital: number;
  total: number;
  early: boolean;
  incomePct: number;
  capitalPct: number;
}

/** Tax on selling `shares` of a grant at `price` on `date` (Section 102 capital-gains track): before the 102 date the
    whole value is taxed as income; from it the part up to the price at grant as income and the rise above it as
    capital gains (below the grant price, all of it as income). null when it needs the price at grant and has none. */
export function taxOnSale(g: Grant, shares: number, price: number, date: string): TaxSplit | null {
  const incomePct = g.incomePct ?? DEFAULT_INCOME_PCT, capitalPct = g.capitalPct ?? DEFAULT_CAPITAL_PCT;
  const gross = shares * price;
  if (date < date102(g.granted)) {
    const income = gross * incomePct / 100;
    return { incomeBase: gross, income, capitalBase: 0, capital: 0, total: income, early: true, incomePct, capitalPct };
  }
  if (!(g.grantPrice && g.grantPrice > 0)) return null;
  const incomeBase = shares * Math.min(price, g.grantPrice), capitalBase = shares * Math.max(0, price - g.grantPrice);
  const income = incomeBase * incomePct / 100, capital = capitalBase * capitalPct / 100;
  return { incomeBase, income, capitalBase, capital, total: income + capital, early: false, incomePct, capitalPct };
}

export interface SaleScenario {
  /** now: what's vested today; at102: what's vested by the 102 date, sold on it; all: every batch, sold on the last */
  key: "now" | "at102" | "all";
  date: string;
  shares: number;
  gross: number;
  tax: TaxSplit | null;
}

/** When selling could happen, at one price (in the stock's currency): now, on the 102 date (if it's ahead), and once
    every batch is in (if that's later still). Only shares still held count. */
export function saleScenarios(g: Grant, price: number, today = todayStr()): SaleScenario[] {
  const d102 = date102(g.granted);
  const st = grantStatus(g, today);
  const make = (key: SaleScenario["key"], date: string, shares: number): SaleScenario =>
    ({ key, date, shares, gross: shares * price, tax: shares ? taxOnSale(g, shares, price, date) : null });
  const out = [make("now", today, st.vested)];
  if (d102 > today) out.push(make("at102", d102, grantStatus(g, d102).vested));
  const last = st.last && st.last > (d102 > today ? d102 : today) ? st.last : undefined;
  if (last && st.unvested) out.push(make("all", last, st.vested + st.unvested));
  return out;
}
