/* Home's Training card (`train` in HOME_CARDS; its heading and fold are Home's): one row per routine followed, with
   today's (weekly) or the next (rotation) workout and Start; done today shows a check, a rest day what's next.
   Loaded with Training's code (lazyPart from Home), so Home itself doesn't carry the catalog. */
import "./train.css";
import { todayPlans, type TodayPlan } from "./lib/routine";
import { routineName } from "./views/Routines";
import { workoutSummary } from "./lib/workout";
import { hasTraining, useAppState, type AppState } from "./state/store";
import { startWorkout } from "./views/Player";
import { IconCheck, IconPlay } from "./components/Icons";
import { trainHref } from "./nav";

function Row({ s, plan }: { s: AppState; plan: TodayPlan }) {
  const { routine: r, workout: w, done } = plan;
  const name = routineName(r);
  const doneHere = done && (r.kind === "rotation" || (w && done.workoutId === w.id));
  return (
    <li className="train-home-row">
      <div className="grow">
        <span className="eyebrow"><a href={trainHref("routines", r.id)}>{name}</a></span>
        {doneHere && r.kind === "weekly" ? (
          <p className="train-home-title"><span className="done-mark"><IconCheck width={14} height={14} /></span> {w?.name || "Workout"} done</p>
        ) : w ? (
          <p className="train-home-title"><a href={trainHref("workouts", w.id)}>{w.name || "Untitled workout"}</a></p>
        ) : (
          <p className="train-home-title">{r.kind === "weekly" ? "Rest day" : "Nothing in the rotation"}</p>
        )}
        <p className="muted small">
          {doneHere && r.kind === "rotation" ? <>Done today: {done!.workoutName || "Workout"} · up next </> : null}
          {w && !(doneHere && r.kind === "weekly") ? workoutSummary(w, s.customExercises)
            : plan.next ? <>Next: {plan.next.when} · {plan.next.w.name || "Untitled workout"}</> : null}
        </p>
      </div>
      {w && !(doneHere && r.kind === "weekly") && (
        <button type="button" className="btn primary sm" onClick={() => startWorkout(w)} aria-label={`Start ${w.name || "workout"}`}><IconPlay width={16} height={16} /> Start</button>
      )}
    </li>
  );
}

export default function TrainHomeCard() {
  const s = useAppState();
  if (!hasTraining()) {
    return (
      <div className="train">
        <p className="muted small">Workouts, routines and their history. <a href={trainHref("settings")}>Bring in Workout Path</a> or <a href={trainHref("workouts")}>build a workout</a>.</p>
      </div>
    );
  }
  const plans = todayPlans(s);
  return (
    <div className="train">
      {plans.length ? (
        <ul className="train-home">{plans.map((p) => <Row key={p.routine.id} s={s} plan={p} />)}</ul>
      ) : (
        <p className="muted small">No routine followed. <a href={trainHref("")}>Open Training</a> to start a workout or plan the week.</p>
      )}
    </div>
  );
}
