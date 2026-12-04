/* The UI audit's way into the app: added to src/main.tsx only by the audit's own build (vite.audit.ts), never in
   the app the site serves. It gives the harness `window.__audit`: load the test vault, open a sheet, set up
   Training and Finance, and say when the app is ready, so the harness drives the real app with no clicks it
   can't rely on. */
import { applyRemote, flush, getSnapshot, readFile } from "../../src/state/store";
import { closeSheetReq, openSheet, type SheetReq } from "../../src/lib/sheets";
import { writeSetting } from "../../src/state/settings";
import { setMeta } from "../../src/state/db";
import { setTheme, type Theme } from "../../src/lib/theme";
import { hideToast } from "../../src/lib/toast";
import { TEMPLATES } from "../../src/workout/data/templates";
import { createFromTemplate, createRoutine } from "../../src/workout/state/actions";
import { getState as trainState, update as trainUpdate } from "../../src/workout/state/store";
import "../../src/finance/state/boot";
import { setUp as finSetUp, unlock as finUnlock } from "../../src/finance/state/lock";
import { fixtureFiles, fixtureFeed } from "./fixture";

type Audit = {
  ready: () => boolean;
  /** the test vault, the cached feed, settings per device; then the harness reloads */
  seed: () => Promise<void>;
  sheet: (r: SheetReq) => void;
  theme: (t: Theme) => void;
  hideToast: () => void;
  /** Training: two workouts from templates, a weekly routine followed; once */
  training: () => void;
  /** Finance: set up with the PIN 1234 (the examples), or unlock it */
  finance: () => Promise<void>;
  read: (path: string) => string | undefined;
  /** the synced accent (none = plum) */
  accent: (a: string | undefined) => void;
  close: () => void;
  /** Training's first workout and routine, for their pages' routes */
  trainIds: () => { workout?: string; routine?: string };
};

const audit: Audit = {
  ready: () => getSnapshot().index.docs.size > 0,
  async seed() {
    applyRemote(Object.entries(fixtureFiles()).map(([path, content]) => ({ path, content })));
    await setMeta("feed", { text: JSON.stringify(fixtureFeed()) });
    await flush();
  },
  sheet: (r) => openSheet(r),
  theme: (t) => setTheme(t),
  hideToast: () => hideToast(),
  training() {
    if (trainState().workouts.length) return;
    const ids = TEMPLATES.slice(0, 3).map((t) => createFromTemplate(t));
    const rid = createRoutine();
    trainUpdate((s) => {
      const r = s.routines.find((x) => x.id === rid);
      if (r) {
        r.name = "Week plan";
        r.kind = "weekly";
        r.days = [ids[0], null, ids[1], null, ids[2], null, null];
      }
      if (!s.following.includes(rid)) s.following.push(rid);
    });
  },
  async finance() {
    try { await finUnlock("1234"); } catch { await finSetUp("1234"); }
  },
  read: (path) => readFile(path),
  accent: (a) => writeSetting("accent", a),
  close: () => closeSheetReq(),
  trainIds: () => {
    const s = trainState();
    return { workout: s.workouts.find((w) => !w.deletedAt)?.id, routine: s.routines.find((r) => !r.deletedAt)?.id };
  },
};

(window as unknown as { __audit: Audit }).__audit = audit;
