/* The UI audit's way into the app: added to src/main.tsx only by the audit's own build (vite.audit.ts), never in
   the app the site serves. It gives the harness `window.__audit`: load the test vault, open a sheet, set up
   Training and Finance, and say when the app is ready, so the harness drives the real app with no clicks it
   can't rely on. */
import { applyRemote, flush, getSnapshot, readFile } from "../../src/state/store";
import { closeSheetReq, openSheet, type SheetReq } from "../../src/lib/sheets";
import { writeSetting } from "../../src/state/settings";
import { setMeta } from "../../src/state/db";
import { setTheme, type Theme } from "../../src/lib/theme";
import { hideToast } from "../../src/lib/toast";
import { TEMPLATES } from "../../src/workout/data/templates";
import { createFromTemplate, createRoutine } from "../../src/workout/state/actions";
import { getState as trainState, update as trainUpdate } from "../../src/workout/state/store";
import "../../src/finance/state/boot";
import { setUp as finSetUp, unlock as finUnlock } from "../../src/finance/state/lock";
import { editSource as finEditSource, setSettings as finSetSettings } from "../../src/finance/state/actions";
import { snapshotsOf as finSnapshotsOf } from "../../src/finance/lib/finance";
import { putMarket } from "../../src/finance/state/market";
import { getState as finState, update as finUpdate } from "../../src/finance/state/store";
import { fixtureFiles, fixtureFeed } from "./fixture";

type Audit = {
  ready: () => boolean;
  /** the test vault, the cached feed, settings per device; then the harness reloads */
  seed: () => Promise<void>;
  sheet: (r: SheetReq) => void;
  theme: (t: Theme) => void;
  hideToast: () => void;
  /** Training: two workouts from templates, a weekly routine followed; once */
  training: () => void;
  /** Finance: set up with the PIN 1234 (the examples), or unlock it */
  finance: () => Promise<void>;
  /** Finance's market values: the S&P example with holdings, the pension following SPY, made-up prices */
  financeMarket: () => void;
  /** Finance's RSUs: an RSU investment "audit-rsu" with two grants around today, and a price */
  financeRsu: () => void;
  read: (path: string) => string | undefined;
  /** the synced accent (none = plum) */
  accent: (a: string | undefined) => void;
  close: () => void;
  /** Training's first workout and routine, for their pages' routes */
  trainIds: () => { workout?: string; routine?: string };
};

const audit: Audit = {
  ready: () => getSnapshot().index.docs.size > 0,
  async seed() {
    applyRemote(Object.entries(fixtureFiles()).map(([path, content]) => ({ path, content })));
    await setMeta("feed", { text: JSON.stringify(fixtureFeed()) });
    await flush();
  },
  sheet: (r) => openSheet(r),
  theme: (t) => setTheme(t),
  hideToast: () => hideToast(),
  training() {
    if (trainState().workouts.length) return;
    const ids = TEMPLATES.slice(0, 3).map((t) => createFromTemplate(t));
    const rid = createRoutine();
    trainUpdate((s) => {
      const r = s.routines.find((x) => x.id === rid);
      if (r) {
        r.name = "Week plan";
        r.kind = "weekly";
        r.days = [ids[0], null, ids[1], null, ids[2], null, null];
      }
      if (!s.following.includes(rid)) s.following.push(rid);
    });
  },
  async finance() {
    try { await finUnlock("1234"); } catch { await finSetUp("1234"); }
  },
  financeMarket() {
    finSetSettings((x) => { x.quotesKey = "audit-key"; x.quotesKeyAt = 1; });
    finEditSource("ex-sp500", (x) => {
      x.valueBy = "holdings";
      x.holdings = [{ symbol: "VOO", qty: 42, cost: 18_500 }, { symbol: "AAPL", qty: 15 }, { symbol: "NOPE", qty: 3 }];
      x.cash = 312.4;
    });
    finEditSource("ex-pension", (x) => { x.valueBy = "track"; x.track = { symbol: "SPY" }; });
    const base = finSnapshotsOf(finState(), "ex-pension").at(-1)?.date ?? "2026-10-01";
    const now = Date.now();
    putMarket({
      quotes: {
        VOO: { price: 612.35, prev: 608.1, currency: "USD", time: now - 600_000, at: now, open: true },
        AAPL: { price: 345.87, prev: 346.85, currency: "USD", time: now - 600_000, at: now, open: true },
        SPY: { price: 667.2, prev: 663.9, currency: "USD", time: now - 600_000, at: now, open: true },
      },
      closes: { [`SPY@${base}`]: 641.5 },
      rates: { [base]: 3.71 },
    });
  },
  financeRsu() {
    finSetSettings((x) => { x.quotesKey = "audit-key"; x.quotesKeyAt = 1; });
    const y = new Date().getFullYear();
    const q = (n: number) => [3, 6, 9, 12].map((mo) => ({ date: `${y + n}-${String(mo).padStart(2, "0")}-15`, shares: 125 }));
    finUpdate((d) => {
      if (d.sources.some((x) => x.id === "audit-rsu")) return;
      d.sources.push({
        id: "audit-rsu", name: "Company RSUs", kind: "rsu", currency: "USD", returnPct: 7, feeBalancePct: 0, feeDepositPct: 0, monthly: 0, raisePct: 0, color: 4, updatedAt: Date.now(),
        grants: [
          { id: "g1", symbol: "NVDA", name: "New hire", granted: `${y - 2}-01-15`, grantPrice: 120, vests: [...q(-1).map((v, i) => (i === 0 ? { ...v, sold: 50 } : v)), ...q(0), ...q(1)] },
          { id: "g2", symbol: "NVDA", name: "2026 refresh", granted: `${y}-03-01`, vests: [...q(1), ...q(2)].map((v) => ({ ...v, shares: 60 })) },
        ],
      });
    });
    const now = Date.now();
    putMarket({ quotes: { NVDA: { price: 182.4, prev: 179.9, currency: "USD", time: now - 600_000, at: now, open: true } } });
  },
  read: (path) => readFile(path),
  accent: (a) => writeSetting("accent", a),
  close: () => closeSheetReq(),
  trainIds: () => {
    const s = trainState();
    return { workout: s.workouts.find((w) => !w.deletedAt)?.id, routine: s.routines.find((r) => !r.deletedAt)?.id };
  },
};

(window as unknown as { __audit: Audit }).__audit = audit;
