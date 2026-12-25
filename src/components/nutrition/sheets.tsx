/* The food log's sheets (PLAN.md §15), loaded with the Nutrition page (App.tsx renders them lazily):
   Add (type lines, each matched as you type; recent foods and recipes as chips; Claude's estimate), a line (its food,
   amount, every nutrient), which food a name means, Targets & supplements (Me.md), my own food, and the Claude key. */
import { useMemo, useRef, useState } from "react";
import { NUTRIENTS, type NutrientKey, type Nutrients } from "../../../shared/nutrients.ts";
import { DEFAULT_MEALS, amountStep, foodDayPath, foodKey, lineResult, lineWithAmount, mealForHour, parseDay, parseSupplement, readLine, splitEntry, type LineRead, type LineResult } from "../../../shared/nutrition.ts";
import { isHebrew, unitLabel } from "../../../shared/recipes.ts";
import { textDir } from "../../lib/dir";
import { IconMinus, IconPlus } from "../Icons";
import { DEFAULT_PROTEIN_PER_KG } from "../../../shared/dri.ts";
import { todayISO } from "../../../shared/vault.ts";
import { addDays } from "../../lib/dates";
import { docHref } from "../../lib/route";
import { openSheet, type SheetReq } from "../../lib/sheets";
import { useIndex } from "../../state/store";
import {
  addFoodLines, hebrewName, makeCtx, removeMyFood, saveMe, saveMyFood, searchFoods, setFoodLine, setFoodName, setUnitGrams, shortName,
  targetsOf, useDay, useFoodDb, useFoodsFile, useMe, type FoodDb,
} from "../../state/nutrition";
import { Field, Seg, Select, Sheet, Stepper, closeSheet } from "../ui";
import { fmtAmount, fmtPct, lineSub } from "./parts";
import { EstimateButton } from "./estimate";
import { FoodLookup, lookupMoney } from "./lookup";
import type { Found } from "../../state/foodLookup";

type Req<K extends SheetReq["kind"]> = Extract<SheetReq, { kind: K }>;

export function NutritionSheets({ sheet, onClose }: { sheet: SheetReq; onClose: () => void }) {
  switch (sheet.kind) {
    case "foodAdd": return <AddSheet key={sheet.date + (sheet.meal ?? "")} req={sheet} onClose={onClose} />;
    case "foodLine": return <LineSheet key={`${sheet.date}:${sheet.line}`} req={sheet} onClose={onClose} />;
    case "foodPick": return <PickSheet key={sheet.name} name={sheet.name} onClose={onClose} />;
    case "foodMe": return <MeSheet onClose={onClose} />;
    case "myFood": return <MyFoodSheet key={sheet.id ?? sheet.name ?? ""} req={sheet} onClose={onClose} />;
    default: return null;
  }
}

/** The lines of the last two weeks, most often first: what I eat, to add again with a tap. */
function useRecent(date: string): string[] {
  const ix = useIndex();
  return useMemo(() => {
    const n = new Map<string, number>();
    for (let i = 0; i < 14; i++) {
      const d = ix.docs.get(foodDayPath(addDays(date, -i)));
      if (!d || d.sealed) continue;
      for (const m of parseDay(d.body).meals) for (const it of m.items) n.set(it.text, (n.get(it.text) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t);
  }, [ix, date]);
}

function AddSheet({ req, onClose }: { req: Req<"foodAdd">; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ix = useIndex();
  const { db } = useFoodDb();
  const foods = useFoodsFile();
  const { day } = useDay(req.date);
  const [meal, setMeal] = useState(req.meal ?? (req.date === todayISO() ? mealForHour(new Date().getHours()) : DEFAULT_MEALS[0]));
  const [text, setText] = useState(req.text ?? "");
  const [picking, setPicking] = useState<string | null>(null);
  const recent = useRecent(req.date);
  const recipes = useMemo(() => [...ix.docs.values()].filter((d) => d.kind === "recipe").sort((a, b) => a.title.localeCompare(b.title)), [ix]);
  const ctx = useMemo(() => (db ? makeCtx(db, foods, ix) : null), [db, foods, ix]);
  const lines = splitEntry(text);
  const results = ctx ? lines.map((l, i) => lineResult(l, i, ctx)) : [];
  const meals = [...DEFAULT_MEALS, ...(day.result?.meals ?? []).map((m) => m.title).filter((t) => t && !DEFAULT_MEALS.includes(t))];
  const append = (line: string) => setText((t) => (t.trim() ? `${t.replace(/\s+$/, "")}\n${line}` : line));
  const add = () => { addFoodLines(req.date, meal, lines); closeSheet(box.current); };

  return (
    <Sheet title="Add food" onClose={onClose} actions={<button type="button" className="btn primary sm" disabled={!lines.length} onClick={add}>Add</button>}>
      <div ref={box} className="form-grid" data-unsaved="save" data-dirty={!!text.trim() && (!!req.typed || text !== (req.text ?? ""))}>
        <Seg label="Meal" className="full" value={meal} onChange={setMeal} options={meals.map((m) => ({ id: m, label: m }))} />
        <textarea className="text-input nut-entry" dir="auto" rows={3} data-autofocus value={text} onChange={(e) => setText(e.target.value)}
          placeholder={"100 g tofu, 2 eggs, 1 slice whole wheat bread\n200 גרם חזה עוף"} aria-label="What you ate" />
        {results.length > 0 && (
          <ul className="item-list nut-preview">
            {results.map((r, i) => (
              <li key={i}>
                <PreviewRow r={r} db={db} onPick={() => setPicking((p) => (p === r.text ? null : r.text))} />
                {picking === r.text && r.read.kind === "food" && (
                  <FoodPicker name={r.read.name} onPick={() => setPicking(null)} back={{ kind: "foodAdd", date: req.date, meal, text, typed: true }} />
                )}
              </li>
            ))}
          </ul>
        )}
        <EstimateButton text={text} onLines={(ls) => setText(ls.join("\n"))} />
        {recent.length > 0 && (
          <Field label="Recent">
            <div className="chips">{recent.map((t) => <button key={t} type="button" className="chip" dir="auto" onClick={() => append(t)}>{t.replace(/\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g, "$1")}</button>)}</div>
          </Field>
        )}
        {recipes.length > 0 && (
          <Field label="A recipe">
            <Select value="" onChange={(t) => t && append(`1 serving [[${t}]]`)} options={[{ id: "", label: "Choose a recipe…" }, ...recipes.map((r) => ({ id: r.title, label: r.title }))]} />
          </Field>
        )}
        <button type="button" className="link-btn small" onClick={() => openSheet({ kind: "myFood", back: { kind: "foodAdd", date: req.date, meal, text, typed: true } })}>Look up a product, or add one from its label</button>
      </div>
    </Sheet>
  );
}

function PreviewRow({ r, db, onPick }: { r: LineResult; db: FoodDb | null; onPick: () => void }) {
  const name = r.food ? shortName(db, r.food) : undefined;
  return (
    <div className="nut-preview-row">
      <span className={`nut-dot ${r.problem ? "st-low" : "st-met"}`} aria-hidden="true" />
      <span className="grow">
        <span dir="auto">{r.text}</span>
        <span className="muted small"> → <bdi>{r.recipe ? "recipe" : name ?? ""}</bdi> {lineSub(r)}</span>
      </span>
      {r.read.kind === "food" && <button type="button" className="link-btn small" onClick={onPick}>{r.problem === "food" ? "Choose" : "Change"}</button>}
    </div>
  );
}

/** Which food a name means: search the list (my foods first), pick one, and it's remembered. */
function FoodPicker({ name, onPick, back }: { name: string; onPick: (id: string) => void; back?: Req<"myFood">["back"] }) {
  const { db } = useFoodDb();
  const foods = useFoodsFile();
  const [q, setQ] = useState(name);
  const hits = useMemo(() => (db ? searchFoods(db, foods, q, 25) : []), [db, foods, q]);
  if (!db) return <p className="muted small">Loading the food list…</p>;
  return (
    <div className="nut-picker">
      <input className="text-input" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a food" placeholder="Find a food" />
      <ul className="item-list">
        {hits.map((f) => (
          <li key={f.id}>
            <button type="button" className="nut-line" onClick={() => { setFoodName(name, f.id); onPick(f.id); }}>
              <span dir="auto"><b>{shortName(db, f)}</b>{hebrewName(db, f) ? <span className="muted"> · {hebrewName(db, f)}</span> : null}</span>
              <span className="muted small">{f.id.startsWith("my:") ? "My food" : f.name} · {fmtAmount(f.per100.kcal, "kcal")}, {fmtAmount(f.per100.protein, "g")} protein per 100 g</span>
            </button>
          </li>
        ))}
        {!hits.length && q.trim() && <li className="muted small">Nothing by that name.</li>}
      </ul>
      <button type="button" className="link-btn small" onClick={() => openSheet({ kind: "myFood", name, back })}>Not here: look the product up, or add it from its label</button>
    </div>
  );
}

function PickSheet({ name, onClose }: { name: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  return (
    <Sheet title={`Which food is “${name}”?`} onClose={onClose}>
      <div ref={box}><FoodPicker name={name} onPick={() => closeSheet(box.current)} /></div>
    </Sheet>
  );
}

function LineSheet({ req, onClose }: { req: Req<"foodLine">; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const { db } = useFoodDb();
  const { day } = useDay(req.date);
  const { me } = useMe();
  const targets = targetsOf(me, req.date);
  const r = day.result?.items.find((i) => i.line === req.line);
  const [text, setText] = useState(r?.text ?? "");
  const [amt, setAmt] = useState<string | null>(null); // the amount being typed (null: the line's own)
  const [picking, setPicking] = useState(r?.problem === "food");
  const [grams, setGrams] = useState("");
  const saved = useRef(r?.text ?? "");
  const gone = useRef(false); // removed: nothing more to save
  if (!r) return <Sheet title="Food" onClose={onClose}><p className="muted">This line isn't there any more.</p></Sheet>;
  const write = (t: string) => { if (!gone.current && t.trim() && t !== saved.current) { saved.current = t; setFoodLine(req.date, req.line, t); } };
  const save = () => write(text);
  const current = readLine(text);
  const amountOf = (x: LineRead) => (x.kind === "recipe" ? x.servings : x.amount);
  const setAmount = (n: number) => {
    if (!(n > 0) || !Number.isFinite(n)) return;
    const t = lineWithAmount(text, n);
    setText(t); setAmt(null); write(t);
  };
  const typed = () => { if (amt != null) { const n = Number(amt.replace(",", ".")); if (n > 0) return lineWithAmount(text, n); } return text; };
  const commitAmt = () => { const t = typed(); setAmt(null); if (t !== text) { setText(t); write(t); } };
  // typed and not left yet: saved however the sheet closes
  const close = () => { write(typed()); onClose(); };
  const now = amountOf(current);
  const step = amountStep(current);
  const unitText = current.kind === "recipe"
    ? (now === 1 ? "serving" : "servings")
    : current.unit ? unitLabel(current.unit, now, isHebrew(text)) : current.piece ?? "";
  const foodText = current.kind === "recipe" ? current.target : current.name;
  const read = readLine(r.text);
  return (
    <Sheet title="Food" onClose={close}>
      <div ref={box} className="form-grid">
        <Field label="Amount">
          <div className="nut-amount">
            <button type="button" className="btn sm nut-step" aria-label={`${fmtStep(step)} less`} disabled={now - step <= 0} onClick={() => setAmount(Math.round((now - step) * 1000) / 1000)}><IconMinus /></button>
            <input className="text-input nut-amount-input" inputMode="decimal" aria-label="Amount" value={amt ?? fmtStep(now)}
              onFocus={(e) => e.target.select()} onChange={(e) => setAmt(e.target.value.replace(/[^\d.,]/g, ""))} onBlur={commitAmt}
              onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
            <button type="button" className="btn sm nut-step" aria-label={`${fmtStep(step)} more`} onClick={() => setAmount(Math.round((now + step) * 1000) / 1000)}><IconPlus /></button>
            <span className="nut-amount-unit" dir={textDir(`${unitText} ${foodText}`) ?? "auto"}>{unitText ? <b>{unitText} </b> : null}<bdi>{foodText}</bdi></span>
          </div>
          <div className="chips nut-amount-quick">
            {[0.5, 2, 3].map((f) => <button key={f} type="button" className="chip" onClick={() => setAmount(Math.round(now * f * 1000) / 1000)}>{f === 0.5 ? "½" : f}×</button>)}
            {current.kind === "food" && (current.unit === "g" || current.unit === "ml") && [100, 200, 300].filter((g) => g !== now).map((g) => (
              <button key={g} type="button" className="chip" onClick={() => setAmount(g)}><bdi>{g} {unitLabel(current.unit!, g, isHebrew(text))}</bdi></button>
            ))}
          </div>
        </Field>
        <Field label="As written" hint="An amount and a food: 100 g tofu, 2 eggs, 1 cup rice, 1 serving [[Recipe]]">
          <input className="text-input" dir="auto" value={text} onChange={(e) => { setText(e.target.value); setAmt(null); }} onBlur={save} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        </Field>
        {r.food && (
          <p className="small">
            <b dir="auto">{shortName(db, r.food)}</b> <span className="muted">· {r.food.name}</span>
            {r.weighed && <span className="muted"><br />{fmtAmount(r.weighed.grams, "g")}{r.weighed.how ? ` (${r.weighed.how})` : ""}</span>}
          </p>
        )}
        {r.recipe && <p className="small">A serving of <a className="link" href={docHref(r.recipe)} onClick={() => closeSheet(box.current)}>{r.recipe.replace(/^.*\//, "").replace(/\.md$/, "")}</a>, from its ingredients.</p>}
        {r.problem === "recipe" && <p className="muted small">No recipe by that name: check the [[link]].</p>}
        {r.problem === "amount" && r.foodId && (
          <Field label={`How many grams is one ${read.kind === "food" ? read.name : ""}?`} hint="Remembered for this food from now on.">
            <div className="row-between">
              <input className="text-input" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="g" aria-label="Grams in one" />
              <button type="button" className="btn primary sm" disabled={!Number(grams.replace(",", "."))} onClick={() => setUnitGrams(r.foodId!, Number(grams.replace(",", ".")))}>Save</button>
            </div>
          </Field>
        )}
        {read.kind === "food" && (
          <>
            <button type="button" className="link-btn small" onClick={() => setPicking((x) => !x)}>{picking ? "Close" : r.food ? "A different food" : "Choose the food"}</button>
            {picking && <FoodPicker name={read.name} onPick={() => setPicking(false)} />}
          </>
        )}
        {r.nutrients && <NutrientTable n={r.nutrients} targets={targets} />}
        <div className="btn-row">
          <button type="button" className="btn ghost sm danger-text" onClick={() => { gone.current = true; setFoodLine(req.date, req.line, null); closeSheet(box.current); }}>Remove</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Every nutrient in an amount, with its share of the day's target. */
function NutrientTable({ n, targets }: { n: Nutrients; targets: ReturnType<typeof targetsOf> }) {
  return (
    <table className="nut-table">
      <tbody>
        {NUTRIENTS.map((x) => {
          const t = targets?.targets[x.key as NutrientKey];
          const v = n[x.key];
          return (
            <tr key={x.key}>
              <th scope="row">{x.name}</th>
              <td>{fmtAmount(v, x.unit)}</td>
              <td className="muted">{t && v != null ? fmtPct(v / t.amount) : ""}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function MeSheet({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const ix = useIndex();
  const { me, sealed } = useMe();
  const habits = useMemo(() => [...ix.docs.values()].filter((d) => d.kind === "habit"), [ix]);
  const [sex, setSex] = useState(me.sex ?? "");
  const [born, setBorn] = useState(me.born ? String(me.born) : "");
  const [weight, setWeight] = useState(me.weight ? String(me.weight) : "");
  const [perKg, setPerKg] = useState(me.proteinPerKg ?? DEFAULT_PROTEIN_PER_KG);
  const [kcal, setKcal] = useState(me.calories ? String(me.calories) : "");
  const [habit, setHabit] = useState(me.habit ?? (habits.find((h) => /supplement|תוספ/i.test(h.title))?.title ?? ""));
  const [supps, setSupps] = useState(me.supplements.map((s) => s.text).join("\n"));
  if (sealed) return <Sheet title="Targets & supplements" onClose={onClose}><p className="muted">Locked on this device: open your locked notes first.</p></Sheet>;
  const num = (s: string) => { const n = Number(s.replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : undefined; };
  const save = () => {
    saveMe({ sex: sex === "male" || sex === "female" ? sex : undefined, born: num(born), weight: num(weight), proteinPerKg: perKg, calories: num(kcal), habit: habit || undefined, supplements: supps.split("\n") });
    closeSheet(box.current);
  };
  const read = supps.split("\n").filter((l) => l.trim()).map((l) => parseSupplement(l.replace(/^\s*[-*]\s+/, "")));
  return (
    <Sheet title="Targets & supplements" onClose={onClose} actions={<button type="button" className="btn primary sm" onClick={save}>Save</button>}>
      <div ref={box} className="form-grid" data-unsaved="save">
        <p className="muted small">Kept in Nutrition/Me.md, encrypted with your vault.</p>
        <Seg label="Sex" className="full" value={sex} onChange={setSex} options={[{ id: "male", label: "Male" }, { id: "female", label: "Female" }]} />
        <Field label="Year of birth"><input className="text-input" inputMode="numeric" value={born} onChange={(e) => setBorn(e.target.value.replace(/\D/g, ""))} placeholder="1985" /></Field>
        <Field label="Weight (kg)"><input className="text-input" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value.replace(/[^\d.,]/g, ""))} placeholder="75" /></Field>
        <Stepper label="Protein per kg" value={perKg} min={0.8} max={2.4} step={0.1} onChange={(v) => setPerKg(Math.round(v * 10) / 10)} unit="g/kg"
          format={(v) => v.toFixed(1)} />
        {num(weight) && <p className="muted small">That's {Math.round(num(weight)! * perKg)} g of protein a day.</p>}
        <Field label="Calories a day" hint="Optional: without it calories show without a target."><input className="text-input" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value.replace(/\D/g, ""))} placeholder="—" /></Field>
        <Field label="Supplements habit" hint="On days it's ticked, the supplements below count.">
          <Select value={habit} onChange={setHabit} options={[{ id: "", label: "None" }, ...habits.map((h) => ({ id: h.title, label: h.title }))]} />
        </Field>
        <Field label="Supplements" hint="One a line: a name, then what a dose holds. Vitamin D3 · 1 capsule: vitamin D 50 µg (2000 IU works too), magnesium 200 mg">
          <textarea className="text-input" dir="auto" rows={4} value={supps} onChange={(e) => setSupps(e.target.value)} placeholder={"Vitamin D3 · 1 capsule: vitamin D 2000 IU\nMagnesium glycinate · 2 capsules: magnesium 200 mg"} />
        </Field>
        {read.length > 0 && (
          <ul className="nut-sources small">
            {read.map((s, i) => (
              <li key={i}><span className="grow" dir="auto">{s.name}</span>
                <span className="muted">{Object.entries(s.nutrients).map(([k, v]) => { const n = NUTRIENTS.find((x) => x.key === k)!; return `${n.name} ${fmtAmount(v, n.unit)}`; }).join(", ") || "nothing read"}{s.unread.length ? ` · can't read: ${s.unread.join(", ")}` : ""}</span></li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

/** An amount in the field: 300, 1.5, 0.25. */
const fmtStep = (n: number) => String(Math.round(n * 100) / 100);

const LABEL_MAIN: NutrientKey[] = ["kcal", "protein", "fat", "satFat", "carbs", "sugars", "fiber", "sodium"];

function MyFoodSheet({ req, onClose }: { req: Req<"myFood">; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const foods = useFoodsFile();
  const editing = req.id ? foods.mine[req.id.replace(/^my:/, "")] : undefined;
  const [name, setName] = useState(editing?.name ?? req.name ?? "");
  const [named, setNamed] = useState(false); // typed a name myself: a lookup leaves it
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(editing?.per100 ?? {}).map(([k, v]) => [k, String(v)])));
  const [unit, setUnit] = useState(editing?.unitGrams ? String(editing.unitGrams) : "");
  const [more, setMore] = useState(false);
  const [found, setFound] = useState<Found | null>(null);
  const [lookup, setLookup] = useState(!editing);
  // back to the Add sheet it came from (with a line for the new food), on Save and on closing
  const next = useRef<SheetReq | null>(req.back ?? null);
  const leave = () => { if (next.current) openSheet(next.current); else onClose(); };
  const num = (s?: string) => { const n = Number((s ?? "").replace(",", ".")); return s?.trim() && Number.isFinite(n) && n >= 0 ? n : undefined; };
  const fill = (f: Found) => {
    setFound(f);
    setVals(Object.fromEntries(Object.entries(f.per100).map(([k, v]) => [k, String(v)])));
    if (!named || !name.trim()) setName(f.name);
    if (NUTRIENTS.some((n) => !LABEL_MAIN.includes(n.key) && f.per100[n.key] != null)) setMore(true);
  };
  const save = () => {
    const per100: Nutrients = {};
    for (const n of NUTRIENTS) { const v = num(vals[n.key]); if (v != null) per100[n.key] = v; }
    const unitGrams = num(unit) || undefined;
    const from = found?.from ?? editing?.from;
    const id = saveMyFood({ name: name.trim(), per100, unitGrams, ...(from ? { from } : {}) }, req.id);
    // made from a line's name and saved under another: the line's name means it too
    if (req.name && foodKey(req.name) !== foodKey(name)) setFoodName(req.name, id);
    // from the Add sheet's own link: the new food goes in as a line to finish there
    if (req.back && !req.name) {
      const line = unitGrams ? `1 ${name.trim()}` : `100 g ${name.trim()}`;
      const t = req.back.text?.replace(/\s+$/, "") ?? "";
      next.current = { ...req.back, text: t ? `${t}\n${line}` : line };
    }
    closeSheet(box.current);
  };
  const field = (k: NutrientKey) => {
    const n = NUTRIENTS.find((x) => x.key === k)!;
    return (
      <Field key={k} label={`${n.name} (${n.unit})`}>
        <input className="text-input" inputMode="decimal" value={vals[k] ?? ""} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value.replace(/[^\d.,]/g, "") }))} />
      </Field>
    );
  };
  const sizes = [found?.serving && { label: "A serving", g: found.serving }, found?.pack && { label: "The package", g: found.pack }].filter(Boolean) as { label: string; g: number }[];
  return (
    <Sheet title={editing ? "My food" : "My own food"} onClose={leave} actions={<button type="button" className="btn primary sm" disabled={!name.trim()} onClick={save}>Save</button>}>
      <div ref={box} className="form-grid" data-unsaved="save" data-dirty={!!found || undefined}>
        {lookup
          ? <FoodLookup initial={req.name ?? ""} onFound={fill} />
          : <button type="button" className="link-btn small" onClick={() => setLookup(true)}>Look the product up again</button>}
        {found && (
          <div className="food-found" role="status">
            <p className="small">{found.note}{found.usd != null ? ` · ${lookupMoney(found.usd)}` : ""}</p>
            {found.warn && <p className="small food-found-warn">{found.warn}</p>}
            {/^https?:/.test(found.from) && <a className="small" href={found.from} target="_blank" rel="noreferrer">Open the page it's from</a>}
          </div>
        )}
        <Field label="Name" hint="What you'll write in a line: “2 tnuva cottage”, “30 g my protein”.">
          <input className="text-input" dir="auto" value={name} data-autofocus={editing ? true : undefined} onChange={(e) => { setName(e.target.value); setNamed(true); }} />
        </Field>
        <p className="muted small">Per 100 g, from the label.</p>
        <div className="nut-grid">{LABEL_MAIN.map(field)}</div>
        <button type="button" className="link-btn small" onClick={() => setMore((x) => !x)}>{more ? "Fewer" : "Vitamins and minerals on the label"}</button>
        {more && <div className="nut-grid">{NUTRIENTS.filter((n) => !LABEL_MAIN.includes(n.key)).map((n) => field(n.key))}</div>}
        <Field label="One weighs (g)" hint="For counts: “2 my bars”. Optional.">
          <input className="text-input" inputMode="decimal" value={unit} onChange={(e) => setUnit(e.target.value.replace(/[^\d.,]/g, ""))} />
        </Field>
        {sizes.length > 0 && (
          <div className="chips">{sizes.map((x) => <button key={x.label} type="button" className="chip" aria-pressed={unit === String(x.g)} onClick={() => setUnit(String(x.g))}>{x.label}: {x.g} g</button>)}</div>
        )}
        {editing?.from && !found && <p className="muted small">From {/^https?:/.test(editing.from) ? <a href={editing.from} target="_blank" rel="noreferrer">{editing.from.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}</a> : editing.from}.</p>}
        {editing && req.id && <div className="btn-row"><button type="button" className="btn ghost sm danger-text" onClick={() => { removeMyFood(req.id!); closeSheet(box.current); }}>Remove</button></div>}
      </div>
    </Sheet>
  );
}
