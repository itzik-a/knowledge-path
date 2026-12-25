/* The Mac's apps among the launcher's rows (PLAN.md §53; DOM- and Node-free, tests in tests/apps.test.ts): which match
   what's typed, in which order, and where they go between the hub's own rows. */
import { frecency, matchScore, type LaunchItem, type Recent } from "./launch.ts";
import { swapLayout } from "./layout.ts";

export interface MacApp {
  path: string;
  /** as Finder shows it */
  name: string;
  /** the file's own name, when it's another one */
  file?: string | null;
  running?: boolean;
}

export interface AppRows {
  /** what they matched: what's typed, or the same keys in the other layout */
  q: string;
  /** the name starts with it, or it matches and I've opened the app from here before */
  top: LaunchItem[];
  /** a later word of the name starts with it */
  more: LaunchItem[];
}

const FINDER = "/System/Library/CoreServices/Finder.app";

export const appPath = (it: { id: string }): string | null => (it.id.startsWith("app:") ? it.id.slice(4) : null);

function appItem(a: MacApp, twins: boolean): LaunchItem {
  return {
    id: "app:" + a.path, icon: { app: a.path }, title: a.name,
    // two of the same name: where each one is
    sub: ["App", a.running && "running", twins && a.path.slice(0, a.path.lastIndexOf("/"))].filter(Boolean).join(" · "),
    verb: a.running ? "Switch to" : "Open",
    actions: [
      { id: "open", label: a.running ? "Switch to it" : "Open" },
      { id: "reveal", label: "Show in Finder" },
      ...(a.running && a.path !== FINDER ? [{ id: "quit", label: "Quit" }] : []),
    ],
  };
}

function matches(q: string, apps: MacApp[], recent: Recent[], now: number): AppRows {
  const uses = new Map(recent.map((r) => [r.id, frecency(r, now)]));
  const names = new Map<string, number>();
  for (const a of apps) names.set(a.name, (names.get(a.name) ?? 0) + 1);
  const found = apps
    .map((a) => ({ a, used: uses.get("app:" + a.path) ?? 0, score: Math.max(matchScore(q, a.name), a.file ? matchScore(q, a.file) : 0) }))
    .filter((x) => x.score >= 2)
    .sort((x, y) => y.used - x.used || y.score - x.score || x.a.name.localeCompare(y.a.name))
    // one letter says little: a few apps, not a page of them above everything else
    .slice(0, [...q].length === 1 ? 3 : 5);
  const row = (x: (typeof found)[number]) => appItem(x.a, names.get(x.a.name)! > 1);
  const first = (x: (typeof found)[number]) => x.score === 3 || x.used > 0;
  return { q, top: found.filter(first).map(row), more: found.filter((x) => !first(x)).map(row) };
}

/** The apps for what's typed; when none match, for the same keys in the other layout ("דשכשרן" is "safari"; from
    three letters on, so a short Hebrew word isn't taken for one). */
export function appRows(typed: string, apps: MacApp[], recent: Recent[], now: number): AppRows {
  const q = typed.trim();
  if (!q) return { q, top: [], more: [] };
  const r = matches(q, apps, recent, now);
  if (r.top.length || r.more.length || [...q].length < 3) return r;
  const swapped = swapLayout(q);
  return swapped && /[a-z]/i.test(swapped) ? matches(swapped, apps, recent, now) : r;
}

/** The hub's rows (null: not here yet) with the apps between them: those that start with what's typed first, except
    under a page of the hub with exactly that name ("notes"); the others after the hub's rows named by it. */
export function withApps(items: LaunchItem[] | null, a: AppRows): LaunchItem[] | null {
  if (!a.top.length && !a.more.length) return items;
  const rows = items ?? [];
  const exact = rows[0]?.id.startsWith("go:") && rows[0].title.toLowerCase() === a.q.toLowerCase() ? 1 : 0;
  let named = exact;
  while (named < rows.length && matchScore(a.q, rows[named].title) >= 2) named++;
  return [...rows.slice(0, exact), ...a.top, ...rows.slice(exact, named), ...a.more, ...rows.slice(named)];
}
