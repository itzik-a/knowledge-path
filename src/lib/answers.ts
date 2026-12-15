/* The launcher's and ⌘K's instant answers (PLAN.md §28): a sum, a unit, a currency, the time somewhere. Worked out in
   the window that shows them (the launcher window has no vault and needs none for these), as the first row; ↩ copies
   the result. Currency rates are the ECB's daily ones from frankfurter.dev (no key; nothing about me is sent), kept a
   day in localStorage and fetched only when a currency is typed. */
import { useEffect, useState } from "react";
import { calcAnswer, currencyAnswer, currencyQuery, unitAnswer, type Answer, type Rates } from "../../shared/calc.ts";
import type { LaunchItem } from "../../shared/launch.ts";
import { timeAnswer } from "../../shared/timezones.ts";

const KEY = "knowledgePath.rates";
const URL = "https://api.frankfurter.dev/v1/latest";
const FRESH = 12 * 3600_000;

interface Stored { at: number; date: string; rates: Rates }

function readRates(): Stored | null {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Stored | null;
    return j && typeof j.at === "number" && j.rates && typeof j.rates === "object" ? j : null;
  } catch { return null; }
}

let fetching: Promise<Stored | null> | null = null;
/** The rates, fetched again when older than 12 hours (the old ones stay if that fails). */
export function loadRates(): Promise<Stored | null> {
  const have = readRates();
  if (have && Date.now() - have.at < FRESH) return Promise.resolve(have);
  fetching ??= fetch(URL, { cache: "no-store" })
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { date?: string; rates?: Rates };
      if (!j.rates) throw new Error("no rates");
      const s: Stored = { at: Date.now(), date: j.date ?? "", rates: j.rates };
      try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* full */ }
      return s;
    })
    .catch(() => have)
    .finally(() => { fetching = null; });
  return fetching;
}

const ICON = { calc: "sigma", unit: "ruler", money: "coin", time: "clock" } as const;

function row(kind: keyof typeof ICON, a: Answer): LaunchItem {
  return {
    id: `answer:${kind}`, icon: ICON[kind], title: a.title, sub: a.sub, arg: a.copy, verb: "Copy",
    actions: [
      { id: "copy", label: `Copy ${a.copy}`, copy: a.copy },
      ...(a.line !== a.copy ? [{ id: "copyLine", label: `Copy “${a.line}”`, copy: a.line }] : []),
    ],
  };
}

/** The answer for what's typed, if it's a question with one (`pending`: a currency whose rates are on their way). */
export function answerFor(q: string, rates: Stored | null): { item: LaunchItem | null; pending?: boolean } {
  const s = q.trim();
  if (!s || s.length > 120) return { item: null };
  const t = timeAnswer(s, new Date());
  if (t) return { item: row("time", t) };
  const c = currencyQuery(s);
  if (c) {
    if (!rates) return { item: { id: "answer:money", icon: ICON.money, title: `${c.amount} ${c.from} in ${c.to}`, sub: "Getting today's rate…", verb: "Copy" }, pending: true };
    const a = currencyAnswer(c, rates.rates, rates.date);
    if (a) return { item: row("money", a) };
  }
  const u = unitAnswer(s);
  if (u) return { item: row("unit", u) };
  const m = calcAnswer(s);
  if (m) return { item: row("calc", m) };
  return { item: null };
}

/** The answer row for `q`, fetching the rates when a currency is typed. */
export function useAnswer(q: string): LaunchItem | null {
  const [rates, setRates] = useState<Stored | null>(readRates);
  const { item, pending } = answerFor(q, rates && Date.now() - rates.at < 7 * 864e5 ? rates : null);
  const wantsRates = !!currencyQuery(q.trim());
  useEffect(() => {
    if (!wantsRates) return;
    let on = true;
    void loadRates().then((r) => { if (on && r) setRates(r); });
    return () => { on = false; };
  }, [wantsRates]);
  return pending && !navigator.onLine ? { ...item!, sub: "Offline: no rate yet" } : item;
}

export const isAnswer = (it?: LaunchItem) => !!it?.id.startsWith("answer:");
