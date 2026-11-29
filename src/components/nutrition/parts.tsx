/* The food log's display pieces (PLAN.md §15): amounts, the top summary (protein, calories, macros), the vitamins
   and minerals against their targets (lowest first, a swatch for how far along, tap for the foods behind one). */
import { useState } from "react";
import { NUTRIENTS, type Nutrient, type NutrientKey, type Nutrients } from "../../../shared/nutrients.ts";
import { amountFor, progress, type Target, type TargetKey, type Targets } from "../../../shared/dri.ts";
import type { LineResult } from "../../../shared/nutrition.ts";

/** "12.6 g", "272 mg", "0.36 µg", "1,840 kcal" */
export function fmtAmount(v: number | undefined, unit: string): string {
  if (v == null) return "—";
  const n = v >= 100 ? Math.round(v).toLocaleString("en-US") : v >= 10 ? String(Math.round(v)) : v >= 1 ? String(Math.round(v * 10) / 10) : String(Number(v.toPrecision(2)));
  return `${n} ${unit}`;
}
export const fmtPct = (share: number) => `${Math.round(share * 100)}%`;

export type Status = "low" | "some" | "met" | "over";
export function statusOf(amount: number | undefined, t: Target, fromSupplements = 0): { share: number; status: Status } {
  // a nutrient with a level to stay under (sodium) is measured against that level, never "low"
  if (t.limit != null) return { share: (amount ?? 0) / t.limit, status: (amount ?? 0) > t.limit ? "over" : "met" };
  const p = progress(amount ?? 0, t, fromSupplements);
  const share = p.share ?? 0;
  return { share, status: p.over ? "over" : share >= 1 ? "met" : share >= 0.5 ? "some" : "low" };
}
/** The list's order: over a limit first, then low, getting there, met. */
const RANK: Record<Status, number> = { over: 0, low: 1, some: 2, met: 3 };
export const STATUS_LABEL: Record<Status, string> = { low: "Low", some: "Getting there", met: "Met", over: "Over the limit" };

const nut = (k: NutrientKey) => NUTRIENTS.find((n) => n.key === k)! as Nutrient;

/** A bar to a target, with the amount and the target. */
function Bar({ share, status }: { share: number; status: Status }) {
  return <span className={`nut-bar st-${status}`} aria-hidden="true"><span style={{ width: `${Math.min(100, share * 100)}%` }} /></span>;
}

/** Protein (a bar to the target), calories, and the macros. */
export function Summary({ total, targets, label }: { total: Nutrients; targets: Targets | null; label?: string }) {
  const pt = targets?.targets.protein;
  const kt = targets?.targets.kcal;
  const ft = targets?.targets.fiber;
  const p = pt ? statusOf(total.protein, pt) : undefined;
  return (
    <section className="card nut-summary">
      {label && <p className="muted small">{label}</p>}
      <div className="nut-big">
        <div className="nut-big-item">
          <span className="eyebrow">Protein</span>
          <b className="nut-big-num">{fmtAmount(total.protein ?? 0, "g")}</b>
          {pt && p && <><Bar share={p.share} status={p.status === "over" ? "met" : p.status} /><span className="muted small">of {fmtAmount(pt.amount, "g")} · {fmtPct(p.share)}</span></>}
        </div>
        <div className="nut-big-item">
          <span className="eyebrow">Calories</span>
          <b className="nut-big-num">{fmtAmount(total.kcal ?? 0, "kcal")}</b>
          {kt && <><Bar share={(total.kcal ?? 0) / kt.amount} status="some" /><span className="muted small">of {fmtAmount(kt.amount, "kcal")}</span></>}
        </div>
      </div>
      <div className="nut-macros">
        <span><span className="muted">Carbs</span> {fmtAmount(total.carbs ?? 0, "g")}</span>
        <span><span className="muted">Fat</span> {fmtAmount(total.fat ?? 0, "g")}</span>
        <span><span className="muted">Saturated</span> {fmtAmount(total.satFat ?? 0, "g")}</span>
        <span><span className="muted">Sugars</span> {fmtAmount(total.sugars ?? 0, "g")}</span>
        <span><span className="muted">Fiber</span> {fmtAmount(total.fiber ?? 0, "g")}{ft ? <span className="muted"> / {ft.amount}</span> : null}</span>
      </div>
    </section>
  );
}

/** The micronutrients with a target, in the order shown (lowest share first). */
const MICROS: TargetKey[] = [...NUTRIENTS.filter((n) => n.group === "vitamin" || n.group === "mineral").map((n) => n.key), "fiber", "ala", "epaDha"];
const nameOf = (k: TargetKey) => (k === "epaDha" ? "Omega-3 EPA + DHA" : nut(k).name);
const unitOf = (k: TargetKey) => (k === "epaDha" ? "mg" : nut(k).unit);
/** EPA + DHA in mg (stored in g) */
const shown = (k: TargetKey, v: number | undefined) => (v == null ? v : k === "epaDha" ? v * 1000 : v);

export interface Source { label: string; nutrients: Nutrients; supplement?: boolean }

/** Every vitamin and mineral against its target, lowest first; tap one for what it came from. */
export function MicroList({ total, targets, sources, title = "Vitamins and minerals" }: { total: Nutrients; targets: Targets; sources?: Source[]; title?: string }) {
  const [open, setOpen] = useState<TargetKey | null>(null);
  const supp = (k: TargetKey) => (sources ?? []).filter((s) => s.supplement).reduce((a, s) => a + (amountFor(s.nutrients, k) ?? 0), 0);
  const rows = MICROS.filter((k) => targets.targets[k]).map((k) => {
    const t = targets.targets[k]!;
    const amount = amountFor(total, k);
    return { k, t, amount, ...statusOf(amount, t, supp(k)) };
  }).sort((a, b) => RANK[a.status] - RANK[b.status] || a.share - b.share);
  return (
    <section className="card">
      <div className="card-head"><h2>{title}</h2></div>
      <ul className="nut-list">
        {rows.map(({ k, t, amount, share, status }) => (
          <li key={k}>
            <button type="button" className="nut-row" aria-expanded={open === k} onClick={() => setOpen((x) => (x === k ? null : k))}>
              <span className={`nut-dot st-${status}`} role="img" aria-label={STATUS_LABEL[status]} />
              <span className="nut-name">{nameOf(k)}{t.kind === "guide" && <span className="muted small"> (guide)</span>}{t.limit != null && <span className="muted small"> (stay under)</span>}</span>
              <Bar share={share} status={status} />
              <span className="nut-pct">{fmtPct(share)}</span>
            </button>
            {open === k && (
              <div className="nut-detail">
                <p className="small">
                  {t.limit != null ? <>{fmtAmount(amount ?? 0, unitOf(k))}, staying under {fmtAmount(t.limit, unitOf(k))}</> : <>{fmtAmount(shown(k, amount ?? 0), unitOf(k))} of {fmtAmount(shown(k, t.amount), unitOf(k))} <span className="muted">({t.kind})</span></>}
                  {t.ul != null && <span className="muted"> · upper limit {fmtAmount(shown(k, t.ul), unitOf(k))}{t.ulFrom === "supplements" ? " from supplements" : ""}</span>}
                </p>
                <Contributors k={k} sources={sources ?? []} total={amount ?? 0} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="muted small">Targets: the US National Academies' daily intakes for your sex and age. Iodine and biotin aren't in the food list.</p>
    </section>
  );
}

function Contributors({ k, sources, total }: { k: TargetKey; sources: Source[]; total: number }) {
  const parts = sources.map((s) => ({ s, v: amountFor(s.nutrients, k) })).filter((x) => x.v);
  const unknown = sources.filter((s) => !s.supplement && amountFor(s.nutrients, k) == null && Object.keys(s.nutrients).length).length;
  if (!parts.length) return <p className="muted small">Nothing logged has any.{unknown ? ` ${unknown} without a figure.` : ""}</p>;
  return (
    <ul className="nut-sources">
      {parts.sort((a, b) => b.v! - a.v!).slice(0, 8).map(({ s, v }, i) => (
        <li key={i}><span dir="auto" className="grow">{s.label}{s.supplement ? <span className="muted"> · supplement</span> : null}</span><span className="muted">{total ? fmtPct(v! / total) : ""}</span></li>
      ))}
      {unknown > 0 && <li className="muted small">{unknown} {unknown === 1 ? "food has" : "foods have"} no figure for it</li>}
    </ul>
  );
}

/** The sources behind a day: each counted line, and the supplements. */
export function sourcesOf(items: LineResult[], supplements?: Nutrients): Source[] {
  const out: Source[] = items.filter((i) => i.nutrients).map((i) => ({ label: i.text.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1"), nutrients: i.nutrients! }));
  if (supplements && Object.keys(supplements).length) out.push({ label: "Supplements", nutrients: supplements, supplement: true });
  return out;
}

/** "118 g · 105 kcal · 1.3 g protein", or what's missing. */
export function lineSub(r: LineResult): string {
  if (r.problem === "food") return "Which food is it? Tap to choose";
  if (r.problem === "recipe") return "No recipe by that name";
  if (r.problem === "amount") return "How much is one? Tap to say";
  const n = r.nutrients!;
  return [r.weighed ? fmtAmount(r.weighed.grams, "g") : undefined, fmtAmount(n.kcal ?? 0, "kcal"), `${fmtAmount(n.protein ?? 0, "g")} protein`].filter(Boolean).join(" · ");
}
