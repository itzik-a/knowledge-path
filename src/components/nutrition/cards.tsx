/* Two cards outside the Nutrition page (PLAN.md §15), loaded on first use: Home's (today's protein and calories, what's
   been low this week) and a recipe's nutrition per serving (with Log a serving). */
import { useMemo } from "react";
import { NUTRIENTS } from "../../../shared/nutrients.ts";
import { amountFor, type TargetKey } from "../../../shared/dri.ts";
import { mealForHour } from "../../../shared/nutrition.ts";
import { todayISO } from "../../../shared/vault.ts";
import { openSheet } from "../../lib/sheets";
import { useIndex } from "../../state/store";
import { addFoodLines, makeCtx, recipeNutrition, targetsOf, useDay, useFoodDb, useFoodsFile, useMe, useWeek } from "../../state/nutrition";
import { fmtAmount, fmtPct, statusOf } from "./parts";

// sodium is a level to stay under, not one to reach: never "low"
const MICRO_KEYS: TargetKey[] = [...NUTRIENTS.filter((n) => (n.group === "vitamin" || n.group === "mineral") && n.key !== "sodium").map((n) => n.key), "fiber"];
const nameOf = (k: TargetKey) => NUTRIENTS.find((n) => n.key === k)?.name ?? k;

/** Home: started (Me.md or any day logged) → today and this week; else a way in. */
export function NutritionHomeCard() {
  const ix = useIndex();
  const started = useMemo(() => [...ix.docs.values()].some((d) => d.kind === "food"), [ix]);
  if (!started) return <a className="link small" href="#nutrition">Track what you eat: protein, vitamins and minerals against your daily targets</a>;
  return <Today />;
}

function Today() {
  const today = todayISO();
  const { me } = useMe();
  const targets = targetsOf(me, today);
  const { day, loading } = useDay(today);
  const week = useWeek(today);
  if (loading) return <p className="muted small">Loading…</p>;
  const pt = targets?.targets.protein;
  const p = pt ? statusOf(day.total.protein, pt) : undefined;
  const lows = targets && week.logged > 0
    ? MICRO_KEYS.filter((k) => targets.targets[k]).map((k) => ({ k, share: statusOf(amountFor(week.avg, k), targets.targets[k]!).share })).filter((x) => x.share < 0.5).sort((a, b) => a.share - b.share).slice(0, 3)
    : [];
  return (
    <div className="nut-home">
      <div className="nut-home-row">
        <span><b>{fmtAmount(day.total.protein ?? 0, "g")}</b> <span className="muted">protein{pt ? ` of ${fmtAmount(pt.amount, "g")}` : ""}</span></span>
        <span><b>{fmtAmount(day.total.kcal ?? 0, "kcal")}</b></span>
      </div>
      {p && <span className={`nut-bar st-${p.status === "over" ? "met" : p.status}`} aria-hidden="true"><span style={{ width: `${Math.min(100, p.share * 100)}%` }} /></span>}
      {lows.length > 0 && <p className="small"><span className="muted">Low this week:</span> {lows.map((l) => `${nameOf(l.k)} ${fmtPct(l.share)}`).join(", ")}</p>}
      {!targets && <p className="muted small">Set your targets to see how you're doing.</p>}
      <div className="btn-row"><button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "foodAdd", date: today })}>Add food</button></div>
    </div>
  );
}

/** A recipe's nutrition per serving, from its ingredients; unmatched ones can be matched here. */
export function RecipeNutritionCard({ path }: { path: string }) {
  const ix = useIndex();
  const { db, error } = useFoodDb();
  const foods = useFoodsFile();
  const { me } = useMe();
  const targets = targetsOf(me);
  const doc = ix.docs.get(path);
  const r = useMemo(() => (db && doc ? recipeNutrition(doc, makeCtx(db, foods, ix)) : null), [db, doc, foods, ix]);
  if (error) return null;
  if (!r || !doc) return <section className="card"><p className="muted small">Working out the nutrition…</p></section>;
  if (!r.counted) return null; // no ingredient matched: nothing worth showing
  const n = r.perServing;
  const top = targets ? MICRO_KEYS.filter((k) => targets.targets[k] && amountFor(n, k)).map((k) => ({ k, share: (amountFor(n, k) ?? 0) / targets.targets[k]!.amount })).sort((a, b) => b.share - a.share).slice(0, 5) : [];
  const log = () => addFoodLines(todayISO(), mealForHour(new Date().getHours()), [`1 serving [[${doc.title}]]`]);
  return (
    <section className="card">
      <div className="card-head">
        <h2>Nutrition per serving</h2>
        <button type="button" className="btn ghost sm" onClick={log}>Log a serving</button>
      </div>
      <div className="nut-macros">
        <span><b>{fmtAmount(n.kcal ?? 0, "kcal")}</b></span>
        <span><span className="muted">Protein</span> {fmtAmount(n.protein ?? 0, "g")}</span>
        <span><span className="muted">Carbs</span> {fmtAmount(n.carbs ?? 0, "g")}</span>
        <span><span className="muted">Fat</span> {fmtAmount(n.fat ?? 0, "g")}</span>
        <span><span className="muted">Fiber</span> {fmtAmount(n.fiber ?? 0, "g")}</span>
      </div>
      {top.length > 0 && <p className="small"><span className="muted">Most of a day's:</span> {top.map((t) => `${nameOf(t.k)} ${fmtPct(t.share)}`).join(", ")}</p>}
      {r.missing.length > 0 && (
        <div className="nut-missing">
          <p className="muted small">Not counted ({r.missing.length} of {r.missing.length + r.counted}):</p>
          <ul className="chips">
            {r.missing.map((m) => (
              <li key={m.line}>
                {m.problem === "food" && m.read.kind === "food"
                  ? <button type="button" className="chip" dir="auto" onClick={() => openSheet({ kind: "foodPick", name: m.read.kind === "food" ? m.read.name : m.text })}>{m.text} · match</button>
                  : <span className="chip" dir="auto">{m.text}{m.problem === "amount" ? " · no weight" : ""}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
