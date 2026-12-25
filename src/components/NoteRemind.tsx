/* Reminders on notes (PLAN.md §20): the picker (quick picks, a date, a time, a repeat), the Remind me sheet, the line
   under a page's title (the next time, or "Rang" with Clear) and the More menu's item. What's in the file and when
   it rings is shared/reminders.ts; the push goes out through §17's Worker. */
import { useRef, useState, type FormEvent } from "react";
import type { Doc } from "../../shared/index.ts";
import { nextRemind, occurrence, rang, REPEATS, type NoteRemind, type Repeat } from "../../shared/reminders.ts";
import { stampOf, stampTime } from "../../shared/habits.ts";
import { addDays, iso, remindWhen } from "../lib/dates";
import { usePushConfig } from "../lib/push";
import { openSheet } from "../lib/sheets";
import { setReminder } from "../state/actions";
import { useIndex } from "../state/store";
import { IconBell } from "./Icons";
import { Field, Select, Sheet, closeSheet } from "./ui";

const pad = (n: number) => String(n).padStart(2, "0");
const clockOf = (t: Date) => `${pad(t.getHours())}:${pad(t.getMinutes())}`;

export const REPEAT_LABEL: Record<Repeat | "", string> = { "": "Once", daily: "Every day", weekly: "Every week", monthly: "Every month", yearly: "Every year" };

/** How a repeat reads with its first time: "every Monday", "every month on the 8th". */
export function repeatText(r: NoteRemind): string {
  const t = stampTime(r.at);
  switch (r.repeat) {
    case "daily": return "every day";
    case "weekly": return `every ${t.toLocaleDateString("en-GB", { weekday: "long" })}`;
    case "monthly": return `every month on the ${ordinal(t.getDate())}`;
    case "yearly": return `every year on ${t.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}`;
    default: return "";
  }
}
const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

/** The quick picks, from now: later today (in 3 hours, on the hour), this evening, tomorrow morning, next Monday. */
export function quickPicks(now = new Date()): { label: string; at: string }[] {
  const today = iso(now);
  const out: { label: string; at: string }[] = [];
  const later = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 3);
  if (iso(later) === today && later.getHours() < 18) out.push({ label: `Later today (${clockOf(later)})`, at: stampOf(later) });
  if (now.getHours() < 18) out.push({ label: "This evening (19:00)", at: `${today}T19:00` });
  out.push({ label: "Tomorrow morning (09:00)", at: `${addDays(today, 1)}T09:00` });
  const toMonday = ((8 - now.getDay()) % 7) || 7;
  out.push({ label: "Next Monday (09:00)", at: `${addDays(today, toMonday)}T09:00` });
  return out;
}

export interface RemindValue { date: string; time: string; repeat: Repeat | "" }
export const remindValueOf = (r?: NoteRemind): RemindValue => r
  ? { date: r.at.slice(0, 10), time: r.at.slice(11, 16), repeat: r.repeat ?? "" }
  : { date: addDays(iso(new Date()), 1), time: "09:00", repeat: "" };
/** The value as a reminder, or why it can't be one. */
export function remindFrom(v: RemindValue, now = Date.now()): NoteRemind | string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date) || !/^\d{2}:\d{2}$/.test(v.time)) return "Choose a day and a time.";
  const r: NoteRemind = { at: `${v.date}T${v.time}`, ...(v.repeat ? { repeat: v.repeat } : {}) };
  if (!r.repeat && occurrence(r, 0) <= now) return "That time has passed: choose a later one.";
  return r;
}

/** Quick picks, then the day, the time and the repeat. */
export function RemindPicker({ value, onChange }: { value: RemindValue; onChange: (v: RemindValue) => void }) {
  const picks = quickPicks();
  const cur = `${value.date}T${value.time}`;
  return (
    <>
      <div className="chips remind-picks" role="group" aria-label="Quick picks">
        {picks.map((p) => (
          <button key={p.label} type="button" className="chip" aria-pressed={cur === p.at} onClick={() => onChange({ ...value, date: p.at.slice(0, 10), time: p.at.slice(11, 16) })}>{p.label}</button>
        ))}
      </div>
      <div className="form-row">
        <Field label="Day">
          <input className="text-input" type="date" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />
        </Field>
        <Field label="Time">
          <input className="text-input" type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} />
        </Field>
      </div>
      <Field label="Repeat">
        <Select<Repeat | ""> value={value.repeat} onChange={(repeat) => onChange({ ...value, repeat })} label="Repeat"
          options={(["", ...REPEATS] as (Repeat | "")[]).map((id) => ({ id, label: REPEAT_LABEL[id] }))} />
      </Field>
    </>
  );
}

/** "Reminders aren't on for this device yet: set them up." */
export function PushHint() {
  const push = usePushConfig();
  if (push?.device) return null;
  return <p className="muted small">Reminders aren't on for this device yet: <button type="button" className="text-btn" onClick={() => openSheet({ kind: "data", section: "reminders" })}>set them up</button>.</p>;
}

/** Remind me…: set, change or remove a page's reminder. */
export function RemindSheet({ path, onClose }: { path: string; onClose: () => void }) {
  const d = useIndex().docs.get(path);
  const [v, setV] = useState(() => remindValueOf(d?.remind));
  const [err, setErr] = useState("");
  const form = useRef<HTMLFormElement>(null);
  if (!d) return null;
  const save = (e: FormEvent) => {
    e.preventDefault();
    const r = remindFrom(v);
    if (typeof r === "string") { setErr(r); return; }
    const next = nextRemind(r, Date.now());
    setReminder(path, r, next ? `Reminder set: ${remindWhen(next)}` : undefined);
    closeSheet(form.current);
  };
  return (
    <Sheet title={d.remind ? "Reminder" : "Remind me"} onClose={onClose}>
      <form ref={form} className="form-grid" data-unsaved="save" onSubmit={save}>
        <p className="muted small" dir="auto">A notification about <b>{d.title}</b>; a tap opens it.</p>
        <RemindPicker value={v} onChange={(x) => { setV(x); setErr(""); }} />
        <PushHint />
        {err && <p className="form-error" role="alert">{err}</p>}
        <div className="btn-row">
          <button className="btn primary" type="submit">{d.remind ? "Save" : "Set reminder"}</button>
          {d.remind && <button type="button" className="btn ghost" onClick={() => { setReminder(path, null); closeSheet(form.current); }}>Remove reminder</button>}
        </div>
      </form>
    </Sheet>
  );
}

/** Under a page's title: 🔔 the next time (and the repeat), or Rang … with Clear. Tapping it opens the sheet. */
export function ReminderLine({ d }: { d: Pick<Doc, "path" | "remind"> }) {
  const r = d.remind;
  if (!r) return null;
  const now = Date.now();
  const open = () => openSheet({ kind: "remind", path: d.path });
  if (rang(r, now)) {
    return (
      <p className="remind-line rang small">
        <button type="button" className="link-btn" onClick={open}><IconBell className="inline-icon" /> Rang {remindWhen(occurrence(r, 0), now)}</button>
        <button type="button" className="btn ghost sm" onClick={() => setReminder(d.path, null)}>Clear</button>
      </p>
    );
  }
  const next = nextRemind(r, now);
  return (
    <p className="remind-line small">
      <button type="button" className="link-btn" onClick={open}>
        <IconBell className="inline-icon" /> {next ? remindWhen(next, now) : ""}{r.repeat ? <span className="muted"> · {repeatText(r)}</span> : null}
      </button>
    </p>
  );
}

/** "Remind me…" / "Change the reminder" for a page's More menu. */
export const remindItem = (d: Pick<Doc, "path" | "remind">) => ({ label: d.remind ? "Change the reminder…" : "Remind me…", run: () => openSheet({ kind: "remind", path: d.path }) });
