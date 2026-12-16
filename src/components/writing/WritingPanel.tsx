/* The writing course's bar on a writing file's page (PLAN.md §41), under its title: a lesson's place in the course
   and Mark done; an insight note's, essay's or drill's tools come from their own components. */
import type { Doc, Index } from "../../../shared/index.ts";
import { LESSONS, pieceOf } from "../../../shared/writing.ts";
import { openLesson, setLessonDone } from "../../state/writing";
import { IconCheck } from "../Icons";

export function WritingPanel({ d }: { d: Doc; ix: Index }) {
  const kind = pieceOf(d.fm);
  if (kind === "lesson") return <LessonBar d={d} />;
  return null;
}

function LessonBar({ d }: { d: Doc }) {
  const i = LESSONS.findIndex((l) => l.id === d.fm.lesson);
  const l = LESSONS[i];
  if (!l) return null;
  const next = LESSONS[i + 1];
  const done = !!d.fm.done;
  return (
    <div className="write-bar">
      <a className="eyebrow" href="#writing/course">Week {l.week} · lesson {l.n} of {LESSONS.length}</a>
      <div className="btn-row">
        <button type="button" className={`btn sm${done ? " ghost" : " primary"}`} aria-pressed={done} onClick={() => setLessonDone(d.path, !done)}>
          {done ? <><IconCheck width={16} height={16} /> Done</> : "Mark done"}
        </button>
        {next && <button type="button" className="btn ghost sm" onClick={() => void openLesson(next.id)}>Next: {next.title}</button>}
        <a className="btn ghost sm" href="#writing">Writing</a>
      </div>
    </div>
  );
}
