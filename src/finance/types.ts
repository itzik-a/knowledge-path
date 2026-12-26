/* The app's saved state (localStorage `financePath.v1`, and encrypted on the sync service).
   Every list item has `updatedAt` (sync merges per item by it) and an optional `deletedAt` (soft delete).
   Money amounts are plain numbers in the item's own currency. Dates are local "YYYY-MM-DD", months "YYYY-MM".
   New fields must be optional in normalize() (src/state/store.ts) so older saved copies still load. */

export type Currency = "ILS" | "USD";

export type SourceKind = "pension" | "hishtalmut" | "gemel" | "brokerage" | "rsu" | "savings" | "crypto" | "cash" | "realestate" | "other";

/** A position held in a source, valued at its market price (src/finance/lib/market.ts). */
export interface Holding {
  /** the ticker as Twelve Data knows it (VOO, AAPL), or for a coin its symbol as typed (BTC) */
  symbol: string;
  /** a coin's CoinGecko id ("bitcoin"): the holding is priced by CoinGecko */
  coin?: string;
  qty: number;
  /** the average price paid for one, in the currency it's priced in (USD for a US ticker or a coin; optional;
      gives the gain and its percent against today's price) */
  avg?: number;
  /** older copies: what it cost in all, in the source's currency (the gain when there's no `avg`) */
  cost?: number;
}

/** A batch of a grant's shares: mine to sell from its date. */
export interface Vest {
  date: string;
  shares: number;
  /** shares of it sold (they no longer count) */
  sold?: number;
}

/** An RSU grant (src/finance/lib/rsu.ts), in a source of kind "rsu". */
export interface Grant {
  id: string;
  /** the company's ticker (Twelve Data) */
  symbol: string;
  /** e.g. "2026 refresh" */
  name?: string;
  /** the grant date (Section 102's 24 months count from it) */
  granted: string;
  /** the vesting batches, oldest first */
  vests: Vest[];
  /** for the tax estimate: the price at grant (30 trading days' average before it), in the stock's currency */
  grantPrice?: number;
  /** income tax rate on the part up to the grant price, percent (default 47) */
  incomePct?: number;
  /** capital-gains rate on the rest, percent (default 25) */
  capitalPct?: number;
}

/** Today's value from the market: the holdings at their prices, or the latest balance moved as a fund moved since. */
export type ValueBy = "holdings" | "track";

/** One place money is invested. Its balance comes from snapshots; the rest drives the projection. */
export interface Source {
  id: string;
  name: string;
  kind: SourceKind;
  currency: Currency;
  /** expected yearly return before fees, in percent (6 = 6%) */
  returnPct: number;
  /** yearly management fee on the balance, percent (דמי ניהול מצבירה) */
  feeBalancePct: number;
  /** fee taken from each deposit, percent (דמי ניהול מהפקדה) */
  feeDepositPct: number;
  /** monthly contribution, in the source's currency */
  monthly: number;
  /** yearly raise of the monthly contribution, percent */
  raisePct: number;
  /** last month with a contribution ("YYYY-MM"), e.g. retirement; none = for the whole period */
  contribUntil?: string;
  /** categorical colour slot 0–7, fixed when the source is made (colour follows the source) */
  color: number;
  note?: string;
  /** where today's value comes from (none: the latest balance) */
  valueBy?: ValueBy;
  /** for "holdings": what the account holds */
  holdings?: Holding[];
  /** for "holdings": cash in the account beside them, in the source's currency */
  cash?: number;
  /** for "track": a fund the source follows (SPY for an S&P 500 track); `hedged`: a currency-hedged track, so the
      dollar's move doesn't count */
  track?: { symbol: string; hedged?: boolean };
  /** kind "rsu": its grants; the value is the vested shares at today's price */
  grants?: Grant[];
  /** left out of the totals: net worth (Overview, Home), the net-worth chart and the combined projection. It still
      has its own page and can be picked on Projection. */
  excluded?: boolean;
  /** part of the starter examples (shown with an "Example" tag, removable in one go) */
  example?: boolean;
  updatedAt: number;
  deletedAt?: number;
}

/** A source's actual balance on a date, copied from a statement. */
export interface Snapshot {
  id: string;
  sourceId: string;
  date: string;
  balance: number;
  example?: boolean;
  updatedAt: number;
  deletedAt?: number;
}

/** income, an expense, or money moved into an investment (counted as saved, not spent) */
export type TxnKind = "income" | "expense" | "invest";

export interface Txn {
  id: string;
  kind: TxnKind;
  date: string;
  /** always positive; `kind` gives the direction */
  amount: number;
  currency: Currency;
  categoryId: string;
  /** for kind "invest": where the money went */
  sourceId?: string;
  note?: string;
  /** made by this recurring item (id = `r_<recurring id>_<YYYY-MM or YYYY>`) */
  recurringId?: string;
  /** a loan's monthly payment (id = `l_<loan id>_<YYYY-MM>`), made from the loan's schedule; `interest` is its interest part */
  loanId?: string;
  interest?: number;
  /** removed because its loan no longer had that month, not by hand: it comes back when the loan has it again */
  dropped?: true;
  /** one monthly payment of a purchase split into payments (id = `p_<plan id>_<part>`); `total` is the full price */
  plan?: { id: string; part: number; parts: number; total: number };
  example?: boolean;
  updatedAt: number;
  deletedAt?: number;
}

export interface Category {
  id: string;
  name: string;
  /** "invest" categories are for money moved into investments */
  kind: TxnKind;
  emoji: string;
  updatedAt: number;
  deletedAt?: number;
}

/** A transaction that repeats. Due ones are added when the app opens, each with a fixed id, so devices agree. */
export interface Recurring {
  id: string;
  kind: TxnKind;
  amount: number;
  currency: Currency;
  categoryId: string;
  sourceId?: string;
  note?: string;
  every: "month" | "year";
  /** for monthly items: every this many months (2 = every other month, as many bills come), counted from the start
      month; none = every month */
  months?: number;
  /** day of the month, 1–28 */
  day: number;
  /** for yearly items, 1–12 */
  month?: number;
  /** first date it can be due on */
  start: string;
  /** stop after this date */
  end?: string;
  example?: boolean;
  updatedAt: number;
  deletedAt?: number;
}

/** The prime rate from a month on ("YYYY-MM"); the first one also covers the months before it. */
export interface PrimeRate {
  from: string;
  pct: number;
}

/** Money borrowed and paid back in monthly Shpitzer payments (fixed payment, recalculated when the rate changes).
    Its schedule (src/lib/loan.ts) gives each month's payment, interest and balance; due payments become expenses. */
export interface Loan {
  id: string;
  name: string;
  currency: Currency;
  /** the amount borrowed */
  principal: number;
  /** the first payment's date; the others fall on its day of the month (or the month's last day) */
  first: string;
  /** number of monthly payments */
  months: number;
  /** fixed rate, or prime + margin (the prime rate's history is `settings.prime`) */
  rate: "fixed" | "prime";
  /** fixed: the yearly rate in percent; prime: the margin over prime (may be below zero) */
  ratePct: number;
  /** the expense category its payments get */
  categoryId: string;
  /** first month ("YYYY-MM") whose payment is added to Cash flow; earlier ones are only in the schedule */
  addFrom: string;
  /** balances from statements: what was left after that month's payment; the schedule continues from them */
  balances?: { month: string; balance: number }[];
  note?: string;
  updatedAt: number;
  deletedAt?: number;
}

export interface Settings {
  /** currency totals are shown in */
  display: Currency;
  /** ₪ per $1 */
  usdIls: number;
  /** keep usdIls fresh from the daily ECB rate */
  rateAuto: boolean;
  /** when usdIls was last fetched */
  rateAt?: number;
  /** yearly inflation for "today's money", percent */
  inflationPct: number;
  /** low / high scenarios: expected return − / + this many percentage points */
  spreadPct: number;
  /** the prime rate's history, for prime-linked loans, oldest first */
  prime?: PrimeRate[];
  /** Twelve Data API key for stock and fund prices; synced (encrypted) so every device has it */
  quotesKey?: string;
  /** the order of the cards on Finance's pages (components/FinCards.tsx), by page; none = the default */
  cards?: Partial<Record<"overview" | "investments" | "source" | "projection", string[]>>;
  /** when quotesKey was last set or removed: merged on its own, so another device's newer settings don't drop it */
  quotesKeyAt?: number;
  updatedAt: number;
}

export interface AppState {
  v: 1;
  sources: Source[];
  snapshots: Snapshot[];
  txns: Txn[];
  categories: Category[];
  recurring: Recurring[];
  loans: Loan[];
  settings: Settings;
  updatedAt: number;
}
