// Training (src/workout/): its state kept in vault files, against the store kept in memory.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { splitFrontmatter } from "../shared/vault.ts";
import { LIBRARY_PATH, mergeLibrary, mergeYear, parseLibrary, parseYear, sessionsPath, writeLibrary, writeYear } from "../src/workout/lib/files.ts";
import { exerciseNoteBody, parseExerciseNote } from "../src/workout/lib/notes.ts";

const noop = () => {};
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop, toggle: noop } } });
vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

type Store = typeof import("../src/state/store.ts");
type WStore = typeof import("../src/workout/state/store.ts");
type WActions = typeof import("../src/workout/state/actions.ts");
let s: Store, w: WStore, a: WActions;

beforeEach(async () => {
  vi.resetModules();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
  w = await import("../src/workout/state/store.ts");
  a = await import("../src/workout/state/actions.ts");
  s.writeFiles([
    { path: "Topics/Longevity.md", content: "---\nicon: 🧬\n---\n" },
    { path: "Topics/Longevity/Exercise.md", content: "" },
  ]);
});

const session = (id: string, date: string, startedAt: number) => ({ id, workoutId: "x", workoutName: "Legs", date, startedAt, endedAt: startedAt + 60_000, sets: [{ itemId: "i", exerciseId: "plank", set: 1, seconds: 30 }] });

describe("Training's files", () => {
  it("writes one item a line and reads it back", () => {
    const lib = { v: 1 as const, updatedAt: 3, following: ["r"], settings: { restDefault: 60, beeps: true, theme: "system" as const, equipment: [] },
      workouts: [{ id: "a", name: "Legs", blocks: [], updatedAt: 1 }, { id: "b", name: "Core", blocks: [], updatedAt: 2 }], routines: [], customExercises: [] };
    const text = writeLibrary(lib);
    expect(text.split("\n").filter((l) => l.includes('"id":"a"'))).toHaveLength(1);
    expect(text.split("\n").filter((l) => l.includes('"id":"b"'))).toHaveLength(1);
    expect(parseLibrary(text)).toEqual(lib);
    expect(writeLibrary(parseLibrary(text) as never)).toBe(text);
    expect(parseLibrary("not json")).toBeNull();
    const y = { year: "2026", sessions: [session("s2", "2026-11-21", 2), session("s1", "2026-11-20", 1)], deleted: [{ id: "s0", at: 5 }] };
    const yt = writeYear(y);
    expect(parseYear(yt, "2026").sessions.map((x) => x.id)).toEqual(["s1", "s2"]); // by start
    expect(writeYear(parseYear(yt, "2026"))).toBe(yt);
  });

  it("merges a delete against an edit by time, and an Undo after the delete synced", () => {
    const one = session("s1", "2026-11-20", 1);
    const kept = writeYear({ year: "2026", sessions: [one], deleted: [] });
    // a saved workout counts from when it ended (or was last edited); the delete came after that
    const gone = writeYear({ year: "2026", sessions: [], deleted: [{ id: "s1", at: 100_000 }] });
    expect(parseYear(mergeYear("2026", gone, kept), "2026").sessions).toEqual([]);
    const restored = writeYear({ year: "2026", sessions: [{ ...one, updatedAt: 200_000 }], deleted: [] });
    expect(parseYear(mergeYear("2026", gone, restored), "2026").sessions.map((x) => x.id)).toEqual(["s1"]);
    // a library without settings stays without them
    expect(parseLibrary(mergeLibrary(writeLibrary({ workouts: [] } as never), writeLibrary({ workouts: [] } as never))!)!.settings).toBeUndefined();
  });

  it("exercise notes: the Links section holds the links, the rest is the note", () => {
    const body = exerciseNoteBody("Keep the hips level.\n\nSlow on the way down.", [{ url: "https://youtu.be/x", label: "How to [video]" }, { url: "https://example.com/p" }]);
    expect(body).toBe("Keep the hips level.\n\nSlow on the way down.\n\n## Links\n\n- [How to \\[video\\]](https://youtu.be/x)\n- [https://example.com/p](https://example.com/p)\n");
    expect(parseExerciseNote(body)).toEqual({ note: "Keep the hips level.\n\nSlow on the way down.", links: [{ url: "https://youtu.be/x", label: "How to [video]" }, { url: "https://example.com/p" }] });
    // bare URLs, and a section after the links stays in the note
    expect(parseExerciseNote("A\n\n## Links\n- https://a.example/1\n\n## Later\nB")).toEqual({ note: "A\n\n## Later\nB", links: [{ url: "https://a.example/1" }] });
  });
});

describe("Training's store in the vault", () => {
  it("starts empty and writes nothing until something changes", () => {
    expect(w.getState().workouts).toEqual([]);
    expect(w.hasTraining()).toBe(false);
    expect(s.readFile(LIBRARY_PATH)).toBeUndefined();
  });

  it("keeps workouts in library.json and saved workouts in their year's file", () => {
    const id = a.createWorkout();
    expect(parseLibrary(s.readFile(LIBRARY_PATH))!.workouts!.map((x) => x.id)).toEqual([id]);
    expect(w.getState().workouts[0].id).toBe(id);
    const before = s.readFile(LIBRARY_PATH);
    a.addSession(session("s1", "2025-12-30", 1));
    a.addSession(session("s2", "2026-01-02", 2));
    expect(s.readFile(LIBRARY_PATH)).toBe(before); // no rotation moved: the library is untouched
    expect(parseYear(s.readFile(sessionsPath("2025")), "2025").sessions.map((x) => x.id)).toEqual(["s1"]);
    expect(parseYear(s.readFile(sessionsPath("2026")), "2026").sessions.map((x) => x.id)).toEqual(["s2"]);
    expect(w.getState().sessions.map((x) => x.id)).toEqual(["s1", "s2"]);
    // the same object while nothing changed (React's store snapshots)
    expect(w.getState()).toBe(w.getState());
  });

  it("a deleted workout's record goes in its own year, and Undo brings it back", () => {
    a.addSession(session("s1", "2025-12-30", 1));
    a.addSession(session("s2", "2026-01-02", 2));
    const gone = w.getState().sessions[0];
    a.deleteSession("s1");
    const y25 = parseYear(s.readFile(sessionsPath("2025")), "2025");
    expect(y25.sessions).toEqual([]);
    expect(y25.deleted.map((t) => [t.id, t.date])).toEqual([["s1", "2025-12-30"]]);
    expect(parseYear(s.readFile(sessionsPath("2026")), "2026").deleted).toEqual([]);
    a.restoreSession(gone);
    expect(w.getState().sessions.map((x) => x.id).sort()).toEqual(["s1", "s2"]);
    expect(parseYear(s.readFile(sessionsPath("2025")), "2025").deleted).toEqual([]);
  });

  it("an exercise note is a vault note under the Exercise topic, found by its exercise id", () => {
    a.setExerciseNote("plank", "Squeeze the glutes.");
    const paths = s.allRecords().map((r) => r.path).filter((p) => p.startsWith("Training/"));
    expect(paths).toEqual(["Training/Exercises/Plank.md"]);
    const { fm, body } = splitFrontmatter(s.readFile(paths[0])!);
    expect(fm.exercise).toBe("plank");
    expect(fm.topics).toEqual(["[[Exercise]]"]);
    expect(body).toBe("Squeeze the glutes.\n");
    a.addExerciseLink("plank", "https://youtu.be/p", "Form check");
    expect(w.getState().exerciseNotes.plank).toMatchObject({ note: "Squeeze the glutes.", links: [{ url: "https://youtu.be/p", label: "Form check" }] });
    // edited elsewhere (the hub's editor, Obsidian), renamed: still the plank's note
    s.renameFile(paths[0], "Training/Exercises/Planks.md");
    s.writeFile("Training/Exercises/Planks.md", s.readFile("Training/Exercises/Planks.md")!.replace("Squeeze the glutes.", "Squeeze the glutes. Breathe."));
    expect(w.getState().exerciseNotes.plank.note).toBe("Squeeze the glutes. Breathe.");
    a.removeExerciseLink("plank", 0);
    expect(s.readFile("Training/Exercises/Planks.md")).toMatch(/Breathe\.\n$/);
    expect(s.allRecords().filter((r) => !r.deleted && r.path.startsWith("Training/")).map((r) => r.path)).toEqual(["Training/Exercises/Planks.md"]);
  });

  it("a backup merged in writes everything, and the same state gives the same watch files", async () => {
    const { watchFiles } = await import("../src/workout/lib/watch.ts");
    const { normalize } = w;
    const st = normalize({
      updatedAt: 42, following: [],
      workouts: [{ id: "wk", name: "Core", updatedAt: 1, blocks: [{ id: "b", kind: "straight", rounds: 1, restBetween: 60, items: [{ id: "i", exerciseId: "plank", sets: 3, seconds: 30, rest: 45 }] }] }],
      sessions: [session("s1", "2026-11-20", 1)],
      exerciseNotes: { plank: { note: "Hips up", updatedAt: 1 } },
    });
    w.replaceState(st);
    const back = w.getState();
    expect(back.workouts).toEqual(st.workouts);
    expect(back.sessions).toEqual(st.sessions);
    expect(back.exerciseNotes.plank.note).toBe("Hips up");
    expect(watchFiles(back)).toEqual(watchFiles(st));
  });
});
