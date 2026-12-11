/* A topic's Timeline tab (PLAN.md §5, made for History): what's in the topic by the years it's about. Saved links and
   notes by their `period:` (shared/periods.ts), people by their lives, subtopics with a period as bands behind them
   (Ancient, Medieval, Modern…), on one axis whose long empty stretches are squeezed (`axisOf`). What has no period
   yet is listed under it, a tap away from giving it one. */
import { useMemo, useState } from "react";
import { subtree, type Doc, type Index, type Topic } from "../../shared/index.ts";
import { lifeSpan, lifeText } from "../../shared/people.ts";
import { periodLabel } from "../../shared/periods.ts";
import { docHref, topicHref } from "../lib/route";
import { openSheet } from "../lib/sheets";
import { IconHourglass } from "./Icons";
import { TimelineBars, type Span } from "./Timeline";
import { Switch, useSessionState } from "./ui";

const KINDS = ["resource", "note", "path", "recipe"];
const SHOWN = 16;

export function TopicTimeline({ t, ix, items, people, deep }: { t: Topic; ix: Index; items: Doc[]; people: Doc[]; deep: boolean }) {
  const [withPeople, setWithPeople] = useSessionState("kp.topic.timeline.people", true);
  const [all, setAll] = useState(false);

  const { eras, dated, undated } = useMemo(() => {
    const subs = deep ? subtree(ix, t.id).filter((id) => id !== t.id) : t.children;
    const eras: Span[] = subs.flatMap((id) => {
      const s = ix.topics.get(id), p = s && ix.docs.get(s.path)?.period;
      return s && p ? [{ key: "t:" + id, title: s.name, sub: periodLabel(p), start: p.start, end: p.end, href: topicHref(id), cls: "era" }] : [];
    }).sort((a, b) => a.start - b.start);
    const dated: Span[] = [];
    const undated: Doc[] = [];
    for (const d of items) {
      if (!KINDS.includes(d.kind)) continue;
      if (d.period) dated.push({ key: d.path, title: d.title, sub: periodLabel(d.period), start: d.period.start, end: d.period.end, href: docHref(d.path), cls: `k-${d.kind}` });
      else undated.push(d);
    }
    if (withPeople) for (const d of people) {
      const l = d.person && lifeSpan(d.person);
      if (l) dated.push({ key: d.path, title: d.title, sub: lifeText(d.person!), start: l.start, end: l.end, href: docHref(d.path), cls: `k-person${l.open ? " open" : ""}${l.guess ? " guess" : ""}` });
    }
    dated.sort((a, b) => a.start - b.start || a.end - b.end || a.title.localeCompare(b.title));
    undated.sort((a, b) => a.title.localeCompare(b.title));
    return { eras, dated, undated };
  }, [ix, t, items, people, deep, withPeople]);

  const kinds = new Set(dated.map((s) => s.cls!.split(" ")[0]));
  const shown = all ? undated : undated.slice(0, SHOWN);
  return (
    <div className="topic-timeline">
      {people.length > 0 && (
        <label className="switch-row small"><Switch on={withPeople} onChange={setWithPeople} label="Show people" /> People</label>
      )}
      {dated.length || eras.length ? (
        <>
          <TimelineBars spans={[...eras, ...dated]} label={`${t.name} by period`} />
          <p className="timeline-key muted small">
            {kinds.has("k-resource") && <span><i className="k-resource" /> Saved links</span>}
            {kinds.has("k-note") && <span><i className="k-note" /> Notes</span>}
            {kinds.has("k-path") && <span><i className="k-path" /> Study paths</span>}
            {kinds.has("k-recipe") && <span><i className="k-recipe" /> Recipes</span>}
            {kinds.has("k-person") && <span><i className="k-person" /> People</span>}
            {eras.length > 0 && <span><i className="era" /> Subtopics</span>}
          </p>
        </>
      ) : (
        <p className="muted small">Nothing here has a period yet. Give a saved link or a note the years it's about (1789–1799, 27 BC–476, 5th century BC): tap one below, or use Period… in its More menu.{people.length ? " People show by their life dates." : ""}</p>
      )}
      {undated.length > 0 && (
        <>
          <h3 className="sub-head">No period yet <span className="muted">· {undated.length}</span></h3>
          <div className="chips">
            {shown.map((d) => (
              <button key={d.path} type="button" className="chip" dir="auto" onClick={() => openSheet({ kind: "period", path: d.path })} title={`Set the period of ${d.title}`}>
                <IconHourglass width={14} height={14} /> {d.title}
              </button>
            ))}
            {undated.length > SHOWN && <button type="button" className="chip" onClick={() => setAll((x) => !x)}>{all ? "Fewer" : `All ${undated.length}`}</button>}
          </div>
        </>
      )}
    </div>
  );
}

/** How many things the Timeline tab places (the tab's count). */
export function timelineCount(items: Doc[], people: Doc[]): number {
  return items.filter((d) => d.period && KINDS.includes(d.kind)).length + people.filter((d) => d.person && lifeSpan(d.person)).length;
}
