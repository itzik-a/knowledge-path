/* #reminders (PLAN.md §20): every reminder set on a page, the next ones first, then the one-time ones that rang and
   wait to be cleared; and Home's Reminders card (the next 7 days and the ones to clear). */
import { useMemo } from "react";
import type { Doc, Index } from "../../shared/index.ts";
import { nextRemind, occurrence, rang } from "../../shared/reminders.ts";
import { docIcon, docLabel } from "../components/bits";
import { LineIcon } from "../components/LineIcons";
import { IconPlus } from "../components/Icons";
import { PushHint, repeatText } from "../components/NoteRemind";
import { remindWhen } from "../lib/dates";
import { docHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { setReminder } from "../state/actions";
import { useIndex } from "../state/store";

export interface RemindRow { d: Doc; at: number; rang: boolean }

/** The pages with a reminder: the upcoming by their next time, and the ones that rang (latest first). */
export function remindRows(ix: Index, now = Date.now()): { upcoming: RemindRow[]; rung: RemindRow[] } {
  const upcoming: RemindRow[] = [], rung: RemindRow[] = [];
  for (const d of ix.docs.values()) {
    if (!d.remind) continue;
    if (rang(d.remind, now)) { rung.push({ d, at: occurrence(d.remind, 0), rang: true }); continue; }
    const at = nextRemind(d.remind, now);
    if (at != null) upcoming.push({ d, at, rang: false });
  }
  upcoming.sort((a, b) => a.at - b.at || a.d.title.localeCompare(b.d.title));
  rung.sort((a, b) => b.at - a.at);
  return { upcoming, rung };
}

export const newReminder = () => openSheet({ kind: "capture", init: { mode: "reminder" } });

function Row({ r }: { r: RemindRow }) {
  const { d } = r;
  return (
    <li className="remind-row">
      <a className="item-row" href={docHref(d.path)}>
        <span className="thumb glyph" aria-hidden="true"><LineIcon name={docIcon(d)} /></span>
        <span className="item-main">
          <span className="item-title" dir="auto">{docLabel(d)}</span>
          <span className="item-meta">
            <span className={r.rang ? "" : "remind-when"}>{r.rang ? "Rang " : ""}{remindWhen(r.at)}</span>
            {d.remind?.repeat && <span className="muted"> · {repeatText(d.remind)}</span>}
          </span>
        </span>
      </a>
      {r.rang && <button type="button" className="btn ghost sm" onClick={() => setReminder(d.path, null)}>Clear</button>}
    </li>
  );
}

export function RemindList({ rows }: { rows: RemindRow[] }) {
  return <ul className="item-list remind-list">{rows.map((r) => <Row key={r.d.path} r={r} />)}</ul>;
}

export function RemindersPage() {
  const ix = useIndex();
  const { upcoming, rung } = useMemo(() => remindRows(ix), [ix]);
  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Reminders</h1>
          <p className="muted small">The ones set on a page (More → Remind me…) and with + → Reminder.</p>
        </div>
        <div className="head-actions"><button type="button" className="btn sm" onClick={newReminder}><IconPlus /> New reminder</button></div>
      </div>
      <PushHint />
      {!upcoming.length && !rung.length && (
        <section className="card note-card">
          <p className="muted">No reminders yet. On any page, More → <b>Remind me…</b>; or <b>New reminder</b> for something that isn't a note yet: it becomes a note in the Inbox.</p>
        </section>
      )}
      {rung.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Rang, to clear <span className="muted">· {rung.length}</span></h2></div>
          <RemindList rows={rung} />
        </section>
      )}
      {upcoming.length > 0 && (
        <section className="card">
          <div className="card-head"><h2>Coming up <span className="muted">· {upcoming.length}</span></h2></div>
          <RemindList rows={upcoming} />
        </section>
      )}
    </>
  );
}

/** Home's card: the ones that rang and the next 7 days; nothing when there are none. */
export function useHomeReminders(): { rows: RemindRow[]; later: number } {
  const ix = useIndex();
  return useMemo(() => {
    const { upcoming, rung } = remindRows(ix);
    const week = Date.now() + 7 * 86_400_000;
    const soon = upcoming.filter((r) => r.at <= week);
    return { rows: [...rung, ...soon], later: upcoming.length - soon.length };
  }, [ix]);
}
