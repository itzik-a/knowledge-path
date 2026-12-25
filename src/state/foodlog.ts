/* The food log's encryption (PLAN.md §58). Its files (Nutrition/) were made locked, like a locked note: encrypted with the
   passphrase inside a vault that's already encrypted. `openFoodLog` ends that, on every device, once I ask for it, so
   logging lunch needs no PIN. Plain exports keep the food log locked either way (src/state/exportmd.ts). */
import { isPrivate, isSealed } from "../../shared/private.ts";
import { kindOf, setFrontmatter } from "../../shared/vault.ts";
import { showToast } from "../lib/toast";
import { readSettings, writeSetting } from "./settings";
import { allRecords, readFile, unstamped, writeFiles } from "./store";

const LOCKED = setFrontmatter("", { private: true });
/** The setting (synced): the food log is kept with the vault's encryption alone. */
const OPEN = "foodOpen";
export const foodOpen = (s = readSettings()) => s[OPEN] === true;
/** What a new day (or Me.md) starts from. */
export const blankFood = () => (foodOpen() ? "" : LOCKED);
const unlocked = (text: string) => setFrontmatter(text, { private: undefined });

const foodFiles = () => allRecords().filter((r) => !r.deleted && kindOf(r.path) === "food");
/** The log's files locked like a note, and how many of those can't be read here now. */
export function foodLocked(): { files: number; sealed: number } {
  const all = foodFiles().filter((r) => isPrivate(r.content));
  return { files: all.length, sealed: all.filter((r) => isSealed(r.content)).length };
}
/** Take the second encryption off what can be read here. After `openFoodLog`, also for a day that a device with an
    older version made since. */
export function sweepFoodLog(): string[] {
  if (!foodOpen()) return [];
  const todo = foodFiles().filter((r) => isPrivate(r.content) && !isSealed(r.content));
  if (todo.length) unstamped(() => writeFiles(todo.map((r) => ({ path: r.path, content: unlocked(r.content) }))));
  return todo.map((r) => r.path);
}
/** From now on the food log is only as encrypted as the rest of the vault, on every device. */
export function openFoodLog(toast = true) {
  writeSetting(OPEN, true);
  const done = sweepFoodLog();
  if (toast) showToast("The food log is encrypted like the rest of your vault", { label: "Undo", run: () => {
    writeSetting(OPEN, undefined);
    unstamped(() => writeFiles(done.flatMap((path) => { const c = readFile(path); return c == null ? [] : [{ path, content: setFrontmatter(c, { private: true }) }]; })));
  } });
}
