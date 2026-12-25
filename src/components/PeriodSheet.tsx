/* The period a page is about (`period:`, shared/periods.ts): the sheet that sets it (sheet `{ kind: "period", path }`),
   the line under a page's title and the More menu's item. A topic's Timeline tab places the page by it. */
import { useRef, useState, type FormEvent } from "react";
import type { Doc } from "../../shared/index.ts";
import { periodLabel, periodLength, periodOf, periodYears } from "../../shared/periods.ts";
import { openSheet } from "../lib/sheets";
import { setPeriod } from "../state/actions";
import { useIndex } from "../state/store";
import { IconHourglass } from "./Icons";
import { Field, Sheet, closeSheet } from "./ui";

const EXAMPLES = ["1789–1799", "27 BC–476", "5th century BC", "1960s", "1914"];

export function PeriodSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const had = d?.fm.period == null ? "" : String(d.fm.period);
  const [text, setText] = useState(had);
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;
  const p = periodOf(text);
  const bad = !!text.trim() && !p;

  function save(e: FormEvent) {
    e.preventDefault();
    if (bad) return;
    if (text.trim() !== had.trim()) setPeriod(path, text.trim() || null);
    closeSheet(form.current);
  }

  return (
    <Sheet title="Period" onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <p className="muted small" dir="auto">The years <strong>{d.title}</strong> is about (not when it was made): it places it on its topics' timelines.</p>
        <Field label="Years" hint={bad ? undefined : p ? <>{periodYears(p)} · {periodLength(p)}</> : <>For example {EXAMPLES.join(", ")}</>}>
          <input className="text-input" data-autofocus value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. 1789–1799" aria-invalid={bad || undefined} autoCapitalize="off" spellCheck={false} />
        </Field>
        {bad && <p className="form-error" role="alert">Not years I can read. Try {EXAMPLES.slice(0, 3).join(", ")}.</p>}
        <div className="chips">
          {EXAMPLES.map((x) => <button key={x} type="button" className="chip" onClick={() => setText(x)}>{x}</button>)}
        </div>
        <button className="btn primary" type="submit" disabled={bad}>Save</button>
        {had && <button type="button" className="btn ghost danger" onClick={() => { setPeriod(path, null); closeSheet(form.current); }}>Remove the period</button>}
      </form>
    </Sheet>
  );
}

/** Under a page's title, when it has a period: the years (a tap changes them). */
export function PeriodLine({ d }: { d: Pick<Doc, "path" | "period"> }) {
  if (!d.period) return null;
  return (
    <p className="remind-line small">
      <button type="button" className="link-btn" onClick={() => openSheet({ kind: "period", path: d.path })}>
        <IconHourglass className="inline-icon" /> {periodLabel(d.period)}
      </button>
    </p>
  );
}

/** "Period…" / "Change the period…" for a page's More menu. */
export const periodItem = (d: Pick<Doc, "path" | "period">) => ({ label: d.period ? "Change the period…" : "Period…", run: () => openSheet({ kind: "period", path: d.path }) });
