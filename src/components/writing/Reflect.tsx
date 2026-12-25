/* The Reflect card on a journal day (PLAN.md §41, milestone 159): Freewrite, Dig, Savour and Seed put their prompts
   at the end of the entry, with the cursor on the first. Shown once the course has started (or Reflect was switched
   on), on today and the two days before, unless switched off. */
import { useEffect, useState } from "react";
import { FRESH_PAIN, REFLECT, REFLECT_DAYS, TRIGGERS, reflectBlock, seedLine, type ReflectKind, type Trigger } from "../../../shared/reflect.ts";
import { daysBetween, weekInfo } from "../../../shared/writing.ts";
import { todayISO } from "../../../shared/vault.ts";
import { insertInEditor } from "../../lib/insert";
import { setWritingPrefs, useCoursePosition, useWritingPrefs } from "../../state/writing";
import { startFreewrite, stopFreewrite, useFreewrite, type Freewrite } from "../../state/freewrite";
import { IconMore } from "../Icons";
import { Menu } from "../ui";
import { openSheet } from "../../lib/sheets";

export function ReflectCard({ path, date }: { path: string; date: string }) {
  const p = useWritingPrefs();
  const pos = useCoursePosition();
  const fw = useFreewrite();
  const [hint, setHint] = useState<string | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(p.name ?? "");
  const today = todayISO();
  const back = daysBetween(date, today);
  if (p.reflect === false || !p.started || back < 0 || back > REFLECT_DAYS) return null;
  const week = weekInfo(Math.max(1, pos.week));

  const put = (text: string, what: string) => {
    insertInEditor(path, text, { end: true, focus: true });
    setHint(what);
  };
  const reflect = (k: ReflectKind) => {
    if (k === "freewrite") {
      if (fw?.path === path) return;
      startFreewrite(path);
      put("¦", "Write without stopping: no fixing, no rereading. Stuck? Write “I’m stuck” until something comes.");
      return;
    }
    const r = REFLECT.find((x) => x.id === k)!;
    put(reflectBlock(k, p), k === "dig" ? `${r.what} ${FRESH_PAIN}` : r.what);
  };
  const seed = (t?: Trigger) => put(seedLine(t), t ? `A seed of ${TRIGGERS.find((x) => x.id === t)!.name.toLowerCase()}: ${TRIGGERS.find((x) => x.id === t)!.what}. One line is enough.` : "A seed: one line that might be true beyond today.");
  const questions = () => { stopFreewrite(); put(reflectBlock("freewrite", p), "Three short answers under what you wrote."); };
  const saveName = () => {
    const n = name.trim();
    if (!n) return;
    setWritingPrefs({ thirdPerson: true, name: n }, `Dig asks about ${n}`);
    setNaming(false);
  };

  return (
    <div className="reflect" aria-label="Reflect">
      <div className="reflect-row">
        <span className="eyebrow">Reflect</span>
        <span className="grow" />
        <Menu label="Reflect options" icon={<IconMore />} items={[
          { label: "Dig in the third person", checked: !!p.thirdPerson,
            run: () => (p.thirdPerson ? setWritingPrefs({ thirdPerson: undefined }, "Dig asks about “you”") : p.name ? setWritingPrefs({ thirdPerson: true }, `Dig asks about ${p.name}`) : setNaming(true)) },
          p.name ? { label: "Change the name…", run: () => setNaming(true) } : null,
          "-",
          { label: "Ask the coach…", run: () => openSheet({ kind: "coach", path }) },
          "-",
          { label: "Hide on journal days", run: () => setWritingPrefs({ reflect: false }, "Reflect hidden (Writing's ⋯ brings it back)") },
        ]} />
      </div>
      {fw?.path === path && <FreewriteBar fw={fw} onQuestions={questions} />}
      <div className="btn-row reflect-acts">
        {REFLECT.map((r) => (
          <button key={r.id} type="button" className="btn ghost sm" title={r.what} onClick={() => reflect(r.id)}>{r.name}</button>
        ))}
        <Menu label="Plant a seed" text="Seed" start items={[
          { label: "A seed", note: "one line that might be true beyond today", run: () => seed() },
          "-",
          ...TRIGGERS.map((t) => ({ label: t.name, note: t.what, run: () => seed(t.id) })),
        ]} />
      </div>
      {naming && (
        <form className="reflect-name" onSubmit={(e) => { e.preventDefault(); saveName(); }}>
          <label className="muted small" htmlFor="reflect-name">Dig asks about you by name: “What was Sam feeling?” A step back helps you think rather than brood.</label>
          <div className="btn-row">
            <input id="reflect-name" className="text-input" value={name} placeholder="Your first name" autoFocus onChange={(e) => setName(e.target.value)} />
            <button type="submit" className="btn sm primary" disabled={!name.trim()}>Save</button>
            <button type="button" className="btn ghost sm" onClick={() => setNaming(false)}>Cancel</button>
          </div>
        </form>
      )}
      <p className="muted small reflect-hint">{hint ?? week.daily}</p>
    </div>
  );
}

/** The ten minutes left, then the three questions. */
function FreewriteBar({ fw, onQuestions }: { fw: Freewrite; onQuestions: () => void }) {
  const [, tick] = useState(0);
  const left = Math.max(0, Math.ceil((fw.ends - Date.now()) / 1000));
  const over = left === 0;
  useEffect(() => {
    if (over) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [over]);
  return (
    <div className="reflect-row reflect-timer">
      <span className="grow" role="status">{over ? <b>Time. Finish the sentence.</b> : <b role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</b>}</span>
      <button type="button" className={`btn sm${over ? " primary" : " ghost"}`} onClick={onQuestions}>What? So what? Now what?</button>
      {!over && <button type="button" className="btn ghost sm" onClick={stopFreewrite}>Stop</button>}
    </div>
  );
}
