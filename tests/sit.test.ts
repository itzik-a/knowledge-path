// The session timer (src/state/sit.ts): a session that ended while the app was closed is logged when it opens again, on
// the day it ended (PLAN.md §55, finding 18).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { splitFrontmatter } from "../shared/vault.ts";

const HABIT = "Habits/Meditate.md";
const FILE = "---\ngoal: daily\nunit: min\n---\n## Log\n\n- 2026-12-25: 10\n- 2026-12-24: 5\n";
const mem = new Map<string, string>();
let store: typeof import("../src/state/store.ts"), sit: typeof import("../src/state/sit.ts");
const toasts: string[] = [];

/** The app opened: the timer's code first, the notes a while later. */
async function open(s: Record<string, unknown> | null, loadMs = 0) {
  if (s) mem.set("knowledgePath.sit", JSON.stringify({ path: HABIT, title: "Meditate", total: 20 * 60_000, settle: 0, interval: 0, volume: "soft", pausedMs: 0, lastBell: 0, ...s }));
  vi.resetModules();
  vi.doMock("../src/lib/bell", () => ({ playThroughSilentSwitch() {}, primeBell() {}, ringBell() {}, unlockAudio() {} }));
  vi.doMock("../src/lib/toast", () => ({ showToast: (t: string) => { toasts.push(t); } }));
  store = await import("../src/state/store.ts");
  store.memoryOnly();
  sit = await import("../src/state/sit.ts");
  await vi.advanceTimersByTimeAsync(loadMs);
  await store.init();
  store.writeFile(HABIT, FILE);
  await vi.advanceTimersByTimeAsync(1000);
}
const logged = () => splitFrontmatter(store.readFile(HABIT)!).body.split("\n").filter((l) => l.startsWith("- "));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 25, 8, 0)); // the morning of the 25th
  mem.clear(); toasts.length = 0;
  vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } });
  vi.stubGlobal("window", { addEventListener() {}, setInterval, clearInterval });
  vi.stubGlobal("document", { addEventListener() {}, visibilityState: "visible" });
});
afterEach(() => { vi.useRealTimers(); vi.doUnmock("../src/lib/bell"); vi.doUnmock("../src/lib/toast"); vi.unstubAllGlobals(); });

describe("a timed session", () => {
  it("that ended last night with the app closed is logged on last night's day", async () => {
    await open({ started: new Date(2026, 11, 24, 22, 30).getTime() });
    expect(logged()).toEqual(["- 2026-12-25: 10", "- 2026-12-24: 25 min"]);
    expect(toasts).toEqual(["Meditate: 20 min logged on 24 Dec 2026 · 25 min that day"]);
    expect(sit.getSit()).toMatchObject({ logged: 20, doneAt: new Date(2026, 11, 24, 22, 50).getTime() });
  });

  it("isn't dropped when the notes take a while to load", async () => {
    await open({ started: new Date(2026, 11, 24, 22, 30).getTime() }, 3000);
    expect(logged()).toEqual(["- 2026-12-25: 10", "- 2026-12-24: 25 min"]);
  });

  it("over midnight is logged on the day it ended", async () => {
    await open({ started: new Date(2026, 11, 24, 23, 50).getTime() });
    expect(logged()).toEqual(["- 2026-12-25: 30 min", "- 2026-12-24: 5"]);
  });

  it("paused last night and ended this morning is logged on the day it was paused", async () => {
    await open({ total: 0, started: new Date(2026, 11, 24, 21, 0).getTime(), paused: new Date(2026, 11, 24, 21, 12).getTime() });
    sit.endSit(true);
    expect(logged()).toEqual(["- 2026-12-25: 10", "- 2026-12-24: 17 min"]);
  });

  it("ended now is logged today", async () => {
    await open(null);
    sit.startSit({ path: HABIT, title: "Meditate", minutes: 15, settleSec: 0, intervalMin: 0, volume: "soft" });
    await vi.advanceTimersByTimeAsync(15 * 60_000 + 500);
    expect(logged()).toEqual(["- 2026-12-25: 25 min", "- 2026-12-24: 5"]);
    expect(toasts).toEqual(["Meditate: 15 min logged · 25 min today"]);
  });

  it("keeps counting past its end, and logs the extra time only when asked", async () => {
    await open(null);
    sit.startSit({ path: HABIT, title: "Meditate", minutes: 15, settleSec: 10, intervalMin: 5, volume: "soft" });
    await vi.advanceTimersByTimeAsync(10_000 + 15 * 60_000 + 10_000);
    expect(sit.extraMinutes(sit.getSit()!)).toBe(0);
    sit.addExtra(); // nothing to add yet
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    expect(logged()).toEqual(["- 2026-12-25: 25 min", "- 2026-12-24: 5"]); // only the 15 it was set to
    expect(sit.extraMinutes(sit.getSit()!)).toBe(7);
    sit.addExtra();
    expect(logged()).toEqual(["- 2026-12-25: 32 min", "- 2026-12-24: 5"]);
    expect(sit.getSit()).toMatchObject({ logged: 22, over: false });
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    sit.addExtra(); // once
    expect(logged()).toEqual(["- 2026-12-25: 32 min", "- 2026-12-24: 5"]);
  });

  it("adds the extra time on the day it was logged, also after the app was opened again", async () => {
    await open({ started: new Date(2026, 11, 24, 23, 35).getTime() }); // 20 min, to 23:55
    expect(sit.sitExtra(sit.getSit())).toBeUndefined(); // eight hours ago: forgotten
    vi.setSystemTime(new Date(2026, 11, 25, 0, 10));
    sit.addExtra();
    expect(logged()).toEqual(["- 2026-12-25: 10", "- 2026-12-24: 40 min"]);
  });

  it("ended by hand has nothing to add", async () => {
    await open(null);
    sit.startSit({ path: HABIT, title: "Meditate", minutes: 15, settleSec: 0, intervalMin: 0, volume: "soft" });
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    sit.endSit(true);
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    sit.addExtra();
    expect(logged()).toEqual(["- 2026-12-25: 16 min", "- 2026-12-24: 5"]);
  });
});
