/* Training's sections, shared by the sidebar (src/App.tsx, in the main bundle) and Training's own links on the
   iPhone. Kept tiny: only icons and names, no Training code. */
import type { ComponentType, SVGProps } from "react";
import { IconCatalog, IconGear, IconHistory, IconRoutines, IconToday, IconWorkouts } from "./components/Icons";

/** "" is Today (#train). */
export type TrainView = "" | "workouts" | "routines" | "exercises" | "history" | "settings" | "play";
export const TRAIN_SECTIONS: { id: TrainView; label: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: "", label: "Today", Icon: IconToday },
  { id: "workouts", label: "Workouts", Icon: IconWorkouts },
  { id: "routines", label: "Routines", Icon: IconRoutines },
  { id: "exercises", label: "Exercises", Icon: IconCatalog },
  { id: "history", label: "History", Icon: IconHistory },
];
export const TrainSettingsIcon = IconGear;
export const trainHref = (id: TrainView, rest?: string) => `#train${id ? "/" + id : ""}${rest ? "/" + rest : ""}`;

/** "workouts/abc" → { view: "workouts", rest: "abc" }; anything unknown is Today. */
export function trainRoute(sub: string | undefined): { view: TrainView; rest?: string } {
  const [v, ...more] = (sub ?? "").split("/");
  const view = (["workouts", "routines", "exercises", "history", "settings", "play"] as string[]).includes(v) ? v as TrainView : "";
  return { view, rest: more.join("/") || undefined };
}
