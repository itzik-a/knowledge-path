/* What's left of the food log (removed 2026-12-25, PLAN.md §59): its files, if there are any, stay in the vault
   (Nutrition/, and .hub/nutrition/), out of the notes, search and what Claude may read, until I delete them.
   Plain exports lock them either way (src/state/exportmd.ts). */
import { kindOf } from "../../shared/vault.ts";
import { showToast } from "../lib/toast";
import { readSettings } from "./settings";
import { allRecords, removeFiles } from "./store";

/** A setting from when it was used: its files are kept with the vault's encryption alone, not locked like a note. */
export const foodOpen = () => readSettings().foodOpen === true;

/** Its files still in the vault. */
export const foodFiles = () => allRecords().filter((r) => !r.deleted && (kindOf(r.path) === "food" || r.path.startsWith(".hub/nutrition/"))).map((r) => r.path);

/** All of them; the returned function (the toast's Undo) puts them back. */
export function deleteFoodLog(): () => void {
  const undo = removeFiles(foodFiles());
  showToast("The old food log is deleted", { label: "Undo", run: undo });
  return undo;
}
