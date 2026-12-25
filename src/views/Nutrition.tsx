/* #nutrition[/<date>] (PLAN.md §15): a day's meals and what they add up to, or the 7 days to it on average. Loaded on
   first use (App.tsx); the food list loads the first time too. Sheets: components/nutrition/sheets.tsx. */
import { useEffect, useMemo } from "react";
import { DEFAULT_MEALS, type MealResult } from "../../shared/nutrition.ts";
import { todayISO } from "../../shared/vault.ts";
import { addDays, longDate, parseISO } from "../lib/dates";
import { docHref, go } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { useNoteLock } from "../lib/notelock";
import { useHasPassphrase } from "../lib/passphrase";
import { foodOpen, sweepFoodLog } from "../state/foodlog";
import { lineSub, MicroList, sourcesOf, Summary, fmtAmount } from "../components/nutrition/parts";
import { IconBack, IconNext, IconPlus } from "../components/Icons";
import { Seg, useLocalState } from "../components/ui";
import { targetsOf, useDay, useMe, useWeek, type DayView } from "../state/nutrition";

export const nutritionHref = (date?: string) => (date && date !== todayISO() ? `#nutrition/${date}` : "#nutrition");

export default function Nutrition({ sub }: { sub?: string }) {
  const today = todayISO();
  const date = sub && /^\d{4}-\d{2}-\d{2}$/.test(sub) ? sub : today;
  const [mode, setMode] = useLocalState<"day" | "week">("knowledgePath.nutritionMode", "day");
  const { me, sealed: meSealed } = useMe();
  const targets = targetsOf(me, date);
  const { day, loading, error } = useDay(date);
  const hasPass = useHasPassphrase();
  const pinLocked = useNoteLock() === "locked";
  const part = day.sealed || meSealed;
  useEffect(() => { sweepFoodLog(); }, [hasPass]); // a day an older version made locked since the log was left open
  const title = date === today ? "Today" : date === addDays(today, -1) ? "Yesterday" : parseISO(date).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  return (
    <>
      <header className="page-head nut-head">
        <span className="eyebrow">Nutrition</span>
        <div className="month-nav">
          <button type="button" className="icon-btn subtle" aria-label="The day before" onClick={() => go(nutritionHref(addDays(date, -1)))}><IconBack /></button>
          <h1 className="display" title={longDate(date)}>{mode === "week" ? `7 days to ${date === today ? "today" : title}` : title}</h1>
          <button type="button" className="icon-btn subtle" aria-label="The day after" disabled={date >= today} onClick={() => go(nutritionHref(addDays(date, 1)))}><IconNext /></button>
        </div>
        <div className="row-between">
          <Seg label="Show" value={mode} onChange={setMode} options={[{ id: "day", label: "Day" }, { id: "week", label: "7 days" }]} />
          <div className="btn-row">
            {date !== today && <button type="button" className="btn ghost sm" onClick={() => go(nutritionHref())}>Today</button>}
            <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "foodMe" })}>Targets & supplements</button>
          </div>
        </div>
      </header>

      {!hasPass && !pinLocked && !(foodOpen() && !part) && (
        <section className="card nut-note">
          <p><b>Your food log is locked</b> with your passphrase for locked notes. This device doesn't have it yet, so what you add here stays on this device until you enter it.</p>
          <div className="btn-row"><button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "private" })}>Enter passphrase</button></div>
        </section>
      )}
      {(hasPass || pinLocked) && part && (
        <section className="card nut-note"><p>{pinLocked ? "Your food log is locked with your locked notes." : "Part of your food log is still locked on this device. Enter your passphrase to open it."}</p>
          <div className="btn-row"><button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "private" })}>{pinLocked ? "Open them" : "Enter passphrase"}</button></div></section>
      )}
      {!targets && !meSealed && (
        <section className="card nut-note">
          <p><b>Set your targets</b>: your sex and year of birth decide the recommended daily amounts; your weight sets protein (1.2 g per kg).</p>
          <div className="btn-row"><button type="button" className="btn primary sm" onClick={() => openSheet({ kind: "foodMe" })}>Set targets</button></div>
        </section>
      )}
      {error && <section className="card nut-note"><p>{error}. It needs a connection the first time.</p></section>}
      {loading && <section className="card"><p className="muted">Loading the food list…</p></section>}

      {!loading && !error && (mode === "day" ? <DayPart day={day} targets={targets} /> : <WeekPart date={date} targets={targets} />)}
    </>
  );
}

function DayPart({ day, targets }: { day: DayView; targets: ReturnType<typeof targetsOf> }) {
  const r = day.result;
  // the usual meals always, in order, then other headings as written; lines before any heading first
  const meals = useMemo(() => {
    const got = r?.meals ?? [];
    const blank = (t: string): MealResult => ({ title: t, line: -1, items: [], total: {} });
    const loose = got.filter((m) => !m.title && m.items.length);
    const usual = DEFAULT_MEALS.map((t) => got.find((m) => m.title.toLowerCase() === t.toLowerCase()) ?? blank(t));
    const other = got.filter((m) => m.title && !DEFAULT_MEALS.some((t) => t.toLowerCase() === m.title.toLowerCase()));
    return [...loose, ...usual, ...other];
  }, [r]);
  if (day.sealed) return null;
  const sources = sourcesOf(r?.items ?? [], day.supplements?.nutrients);
  return (
    <>
      <Summary total={day.total} targets={targets} />
      {meals.map((m, i) => (
        <section key={`${m.title}:${i}`} className="card nut-meal">
          <div className="card-head">
            <h2 dir="auto">{m.title || "Other"}</h2>
            {m.items.length > 0 && <span className="muted small">{fmtAmount(m.total.kcal ?? 0, "kcal")} · {fmtAmount(m.total.protein ?? 0, "g")} protein</span>}
            <button type="button" className="icon-btn subtle" aria-label={`Add to ${m.title || "this meal"}`} onClick={() => openSheet({ kind: "foodAdd", date: day.date, meal: m.title || DEFAULT_MEALS[0] })}><IconPlus width={20} height={20} /></button>
          </div>
          {m.items.length > 0 && (
            <ul className="item-list nut-lines">
              {m.items.map((it) => (
                <li key={it.line}>
                  <button type="button" className={`nut-line${it.problem ? " problem" : ""}`} onClick={() => openSheet({ kind: "foodLine", date: day.date, line: it.line })}>
                    <span className="nut-line-text" dir="auto">{it.text.replace(/\[\[([^\]|]+)(?:\|([^\]]*))?\]\]/g, (_, a, b) => b || a)}</span>
                    <span className="muted small">{lineSub(it)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
      {day.supplements && (
        <section className="card">
          <div className="card-head"><h2>Supplements</h2><a className="link small" href={docHref(day.supplements.habit.path)}>{day.supplements.habit.title} ticked</a></div>
          <p className="muted small">Counted because the habit is ticked for this day. Edit them in Targets & supplements.</p>
        </section>
      )}
      {r?.notes && <section className="card"><p className="muted small" dir="auto" style={{ whiteSpace: "pre-wrap" }}>{r.notes}</p></section>}
      {targets && <MicroList total={day.total} targets={targets} sources={sources} />}
    </>
  );
}

function WeekPart({ date, targets }: { date: string; targets: ReturnType<typeof targetsOf> }) {
  const { days, avg, logged } = useWeek(date);
  return (
    <>
      <Summary total={avg} targets={targets} label={logged ? `The average of ${logged} ${logged === 1 ? "day" : "days"} with something logged.` : "Nothing logged in these 7 days."} />
      <section className="card">
        <div className="card-head"><h2>Day by day</h2></div>
        <ul className="item-list">
          {[...days].reverse().map((d) => (
            <li key={d.date}>
              <a className="nut-line" href={nutritionHref(d.date)}>
                <span>{parseISO(d.date).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>
                <span className="muted small">{d.sealed ? "locked" : d.result?.items.length ? `${fmtAmount(d.total.kcal ?? 0, "kcal")} · ${fmtAmount(d.total.protein ?? 0, "g")} protein` : "nothing logged"}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
      {targets && logged > 0 && <MicroList total={avg} targets={targets} title="Vitamins and minerals, daily average" />}
    </>
  );
}
