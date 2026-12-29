/* #habits: every habit with today's check and the last 7 days, dragged into my order after Reorder; and one habit's page (#doc/Habits/<name>.md):
   streaks, the last 7 days to tap, the calendar, the log, its description and topics. */
import { versionsItem } from "../components/versionsItem";
import { LineIcon } from "../components/LineIcons";
import { useMemo, useState, type KeyboardEvent } from "react";
import type { Doc, Index } from "../../shared/index.ts";
import { fmtHours, goalLabel, habitIntro, isMinutesHabit } from "../../shared/habits.ts";
import { todayISO } from "../../shared/vault.ts";
import { TopicPicker } from "../components/bits";
import { amountText, habitIcon, HabitRow, Heatmap, LogList, SessionCard, statsOf, TimerCard, WeekStrip } from "../components/habits";
import { IconBack, IconGrip, IconMore, IconPlus } from "../components/Icons";
import { Markdown } from "../components/Markdown";
import { Menu, useMedia } from "../components/ui";
import { back } from "../lib/route";
import { useDragSort } from "../lib/useDragSort";
import { openSheet } from "../lib/sheets";
import { deleteDocs, pinItem, setArchived, setTopics } from "../state/actions";
import { habitsOf, setHabitOrder } from "../state/settings";
import { useIndex } from "../state/store";

export function Habits() {
  const ix = useIndex();
  const all = useMemo(() => habitsOf(ix), [ix]);
  const active = all.filter((d) => !d.habit!.archived);
  const archived = all.filter((d) => d.habit!.archived);
  const [ordering, setOrdering] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const today = todayISO();
  const done = active.filter((d) => d.log?.some((e) => e.date === today)).length;

  const reorder = ordering && active.length > 1;

  return (
    <>
      <div className="page-head row-head">
        <div>
          <h1 className="display">Habits</h1>
          {active.length > 0 && <p className="muted">{done} of {active.length} done today</p>}
        </div>
        <div className="head-actions">
          {reorder ? <button type="button" className="btn primary sm" onClick={() => setOrdering(false)}>Done</button> : <>
            {active.length > 1 && <button type="button" className="icon-btn subtle" title="Reorder" aria-label="Reorder habits" onClick={() => setOrdering(true)}><IconGrip /></button>}
            <button type="button" className="icon-btn subtle" title="New habit" aria-label="New habit" onClick={() => openSheet({ kind: "habit" })}><IconPlus /></button>
          </>}
        </div>
      </div>

      {active.length ? (
        <section className="card">
          {reorder ? <HabitOrder habits={active} ix={ix} />
            : <ul className="item-list habit-list">{active.map((d) => <HabitRow key={d.path} d={d} strip />)}</ul>}
        </section>
      ) : (
        <section className="card empty">
          <h2>No habits yet</h2>
          <p className="muted">Something you want to do every day, or a few times a week: meditate, read 20 pages, write in the journal. Tap the circle to log the day, and the streak keeps count.</p>
          <p className="muted small">Each habit is a note in <code>Habits/</code>, and each day you log is a line in it.</p>
          <button type="button" className="btn primary" onClick={() => openSheet({ kind: "habit" })}><IconPlus /> New habit</button>
        </section>
      )}

      {archived.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h2>Archived <span className="muted">· {archived.length}</span></h2>
            <button type="button" className="btn ghost sm" onClick={() => setShowArchived((x) => !x)}>{showArchived ? "Hide" : "Show"}</button>
          </div>
          {showArchived && <ul className="item-list habit-list">{archived.map((d) => <HabitRow key={d.path} d={d} />)}</ul>}
        </section>
      )}
    </>
  );
}

/** The habits to drag into order by their handles (↑ ↓ on a focused handle move one too). Home follows it. */
function HabitOrder({ habits, ix }: { habits: Doc[]; ix: Index }) {
  const move = (from: number, to: number) => {
    const l = habits.map((d) => d.path);
    l.splice(to, 0, ...l.splice(from, 1));
    setHabitOrder(l, ix);
  };
  const sort = useDragSort(habits.length, move);
  function onKey(e: KeyboardEvent, i: number) {
    const to = e.key === "ArrowUp" ? i - 1 : e.key === "ArrowDown" ? i + 1 : i;
    if (to === i) return;
    e.preventDefault();
    if (to >= 0 && to < habits.length) move(i, to);
  }
  return (
    <ul className="item-list habit-list habit-order">
      {habits.map((d, i) => (
        <li key={d.path} ref={sort.rowRef(i)} style={sort.rowStyle(i)} className={`habit-row${sort.dragging === i ? " lifted" : ""}`}>
          <span className="thumb glyph" aria-hidden="true"><LineIcon name={habitIcon(d)} /></span>
          <span className="item-title grow" dir="auto">{d.title}</span>
          <button type="button" className="icon-btn grip" aria-label={`Reorder ${d.title} (drag, or use the arrow keys)`}
            {...sort.handleProps(i)} onKeyDown={(e) => onKey(e, i)}><IconGrip /></button>
        </li>
      ))}
    </ul>
  );
}

export function HabitPage({ d, ix }: { d: Doc; ix: Index }) {
  const h = d.habit!;
  const s = statsOf(d);
  const wide = useMedia("(min-width: 768px)");
  const intro = habitIntro(d.body);
  const unitWord = (n: number) => `${n} ${s.unit}${n === 1 ? "" : "s"}`;
  const named = d.topicRefs.map((r) => ix.topicOrder.find((id) => id.toLowerCase() === r.toLowerCase() || ix.topics.get(id)!.name.toLowerCase() === r.toLowerCase())).filter((x): x is string => !!x);
  const fixed = (ix.topicsOf.get(d.path) ?? []).filter((id) => !named.includes(id));

  return (
    <>
      <button type="button" className="back link-row" onClick={() => back("#habits")}><IconBack /> Habits</button>
      <section className="card">
        <div className="note-head">
          <span className="page-glyph" aria-hidden="true"><LineIcon name={habitIcon(d)} size={30} /></span>
          <div className="grow">
            <span className="eyebrow">{goalLabel(h.goal)}{h.timer ? " · timed" : h.unit && h.unit !== "times" ? ` · in ${h.unit}` : ""}{h.remind && h.goal.per !== "any" && !h.archived ? ` · reminder ${h.remind}` : ""}{h.archived ? " · Archived" : ""}</span>
            <h1 className="display" dir="auto">{d.title}</h1>
          </div>
          <div className="head-tools">
            <button type="button" className="btn ghost sm" onClick={() => openSheet({ kind: "habit", path: d.path })}>Edit</button>
            <Menu label="More" icon={<IconMore />} items={[
              pinItem(d),
              versionsItem(d.path),
              { label: h.archived ? "Back on Home" : "Archive", run: () => setArchived(d.path, !h.archived) },
              { label: "Delete", danger: true, run: async () => { if (await deleteDocs([d.path], `“${d.title}” and its log`)) back("#habits"); } },
            ]} />
          </div>
        </div>
        {intro && <Markdown body={intro} from={d.path} />}
        <TopicPicker value={named} onChange={(ids) => setTopics(d.path, ids)} fixed={fixed} />

        <dl className="stat-row">
          {h.goal.per === "any"
            ? <div><dt>This week</dt><dd>{s.thisWeek}</dd></div>
            : <>
              <div><dt>Streak</dt><dd>{unitWord(s.current)}</dd></div>
              <div><dt>Best</dt><dd>{unitWord(s.best)}</dd></div>
            </>}
          {h.goal.per === "week"
            ? <div><dt>This week</dt><dd>{s.thisWeek} of {h.goal.times}</dd></div>
            : <div><dt>Last 30 days</dt><dd>{s.last30} {s.last30 === 1 ? "day" : "days"}</dd></div>}
          {h.timer
            ? s.last30 > 0 && s.total30 > 0 && <div><dt>30-day average</dt><dd>{fmtHours(s.total30 / s.last30)}</dd></div>
            : h.unit && s.total30 > 0 && <div><dt>30-day total</dt><dd>{amountText(d, s.total30)}</dd></div>}
        </dl>
      </section>

      {h.timer && <TimerCard d={d} />}
      {isMinutesHabit(h) && <SessionCard d={d} />}

      <section className="card">
        <h2>Last 7 days</h2>
        <WeekStrip d={d} />
      </section>

      <section className="card">
        <h2>{wide ? "Last 6 months" : "Last 4 months"}</h2>
        <Heatmap d={d} weeks={wide ? 26 : 16} />
      </section>

      <LogList d={d} />
    </>
  );
}
