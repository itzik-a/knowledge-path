/* Training (Workout Path, moved in: PLAN.md §11): #train (Today), #train/workouts[/<id>], #train/routines[/<id>],
   #train/exercises[/<exercise id>[/edit] | /new], #train/history[/<session id> | /exercise/<id>], #train/settings,
   #train/play/<workout id> (full screen, rendered by App outside the shell). Loaded on first use (lazyPart). */
import "./train.css";
import { Catalog } from "./views/Catalog";
import { History } from "./views/History";
import { Workouts } from "./views/Workouts";
import { Routines } from "./views/Routines";
import { Today } from "./views/Today";
import { Player } from "./views/Player";
import { TrainSettings } from "./views/Settings";
import { TRAIN_SECTIONS, TrainSettingsIcon, trainHref, trainRoute } from "./nav";

/** Training's own links, for the iPhone (from 768 px the sidebar has them). */
function TrainNav({ view }: { view: string }) {
  return (
    <nav className="train-nav" aria-label="Training">
      {TRAIN_SECTIONS.map(({ id, label, Icon }) => (
        <a key={id} href={trainHref(id)} aria-current={view === id ? "page" : undefined}><Icon /><span>{label}</span></a>
      ))}
      <a href={trainHref("settings")} aria-current={view === "settings" ? "page" : undefined} aria-label="Training settings"><TrainSettingsIcon /></a>
    </nav>
  );
}

export default function Training({ sub }: { sub?: string }) {
  const { view, rest } = trainRoute(sub);
  if (view === "play") return <div className="train"><Player workoutId={rest} /></div>;
  // a page inside a section (a workout, an exercise…) has its own Back link: the iPhone's links show on the lists only
  return (
    <div className="train">
      {!rest && <TrainNav view={view} />}
      {view === "exercises" ? <Catalog selected={rest} />
        : view === "workouts" ? <Workouts sub={rest} />
        : view === "routines" ? <Routines sub={rest} />
        : view === "history" ? <History sub={rest} />
        : view === "settings" ? <TrainSettings />
        : <Today />}
    </div>
  );
}
