// The Mac's floating Scratchpad (components/Scratchpad.tsx) rendered with React on linkedom, the main window stood in:
// nothing typed is lost to a change from another device or to the main window loading, and Saved means saved
// (PLAN.md §55, finding 16).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseHTML } from "linkedom";
import { act } from "react";
import type { Root } from "react-dom/client";

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } });

/** The main window: the note's text, whether it answers, and whether an answer gets lost on the way. */
const h = vi.hoisted(() => ({
  note: "", alive: true, lose: false, old: false, saves: [] as string[], notes: [] as string[],
  listeners: new Map<string, (p: unknown) => void>(),
  onto: null as unknown as (typed: string, base: string, now: string) => string,
}));
const late = <T,>(x: T | null, ms = 5) => new Promise<T | null>((r) => setTimeout(() => r(x), x == null ? 1500 : ms));
vi.mock("../src/lib/native", () => ({
  mac: async () => ({ listen: async (ev: string, run: (p: unknown) => void) => { h.listeners.set(ev, run); return () => h.listeners.delete(ev); }, invoke: async () => null }),
  scratchLoad: () => late(h.alive ? { id: "", text: h.note } : null),
  scratchSave: (t: string, base: string) => {
    if (!h.alive) return late(null);
    h.saves.push(t);
    h.note = h.old ? t : h.onto(t, base, h.note);
    if (h.old || h.lose) { h.lose = false; return late(null); }
    return late({ id: "", ok: true, text: h.note });
  },
  scratchToNote: (t: string, base: string) => { h.notes.push(h.onto(t, base, h.note)); h.note = ""; return late({ id: "", ok: true, text: "Saved" }); },
  scratchUndo: async () => { h.note = h.notes.pop() ?? ""; return true; },
  scratchHide: async () => {},
}));
vi.mock("../src/lib/update", () => ({ newVersionOut: async () => false }));

const { document, window } = parseHTML("<html><body><div id=root></div></body></html>");
Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) });
Object.assign(globalThis, { document, window, HTMLElement: window.HTMLElement, HTMLTextAreaElement: window.HTMLTextAreaElement, IS_REACT_ACT_ENVIRONMENT: true, location: { reload() {} } });
Object.assign(document, { oninput: null });
Object.assign(window.HTMLTextAreaElement.prototype, { selectionStart: 0, setSelectionRange(this: { selectionStart: number }, a: number) { this.selectionStart = a; } });

const { createRoot } = await import("react-dom/client");
const { ontoNote } = await import("../src/state/scratch.ts");
const { Scratchpad } = await import("../src/components/Scratchpad.tsx");
h.onto = ontoNote;

let root: Root;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const area = () => document.querySelector("textarea") as unknown as HTMLTextAreaElement;
const props = () => { const e = area(); return (e as unknown as Record<string, { value: string; onChange: (ev: unknown) => void }>)[Object.keys(e).find((x) => x.startsWith("__reactProps$"))!]; };
const shown = () => props().value;
const foot = () => document.querySelector(".scratch-foot")!.textContent!;
/** Typing at the end (or anywhere: `at`), as React hears it. */
const type = (s: string, at = shown().length) => act(async () => {
  const e = area(), v = shown().slice(0, at) + s + shown().slice(at);
  e.value = v; e.selectionStart = at + s.length;
  props().onChange({ target: e, currentTarget: e });
});
const press = (k: string) => act(async () => { area().dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key: k, metaKey: true, ctrlKey: false }) as never); });
/** The note changed elsewhere: the main window says so. */
const elsewhere = (text: string) => act(async () => { h.note = text; h.listeners.get("kp:scratch-changed")!({ text }); });

describe("the Scratchpad", () => {
  beforeEach(async () => {
    vi.useFakeTimers();
    Object.assign(h, { note: "milk", alive: true, lose: false, old: false, saves: [], notes: [] });
    h.listeners.clear();
    document.querySelector("#root")!.innerHTML = "";
    await act(async () => { root = createRoot(document.querySelector("#root") as never); root.render(<Scratchpad />); });
    await wait(20);
  });
  afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers(); });

  it("shows the note, saves what's typed, and says Saved only once it is", async () => {
    expect(shown()).toBe("milk");
    await type(", bread");
    expect(foot()).toMatch(/^Saving…/);
    await wait(352);
    expect(h.note).toBe("milk, bread");
    expect(foot()).toMatch(/^Saving…/); // sent, not answered yet
    await wait(10);
    expect(foot()).toMatch(/^Saved/);
  });

  it("a line another device adds while I type stays in the note, and shows after a pause with the cursor where it was", async () => {
    await type(", bread");
    await elsewhere("milk\nPassport is in the drawer");
    await type("!");
    await wait(400);
    expect(h.note).toBe("milk, bread!\nPassport is in the drawer");
    expect(shown()).toBe("milk, bread!");
    await type("?");
    await wait(400);
    expect(h.note).toBe("milk, bread!?\nPassport is in the drawer");
    await wait(3000);
    expect(shown()).toBe("milk, bread!?\nPassport is in the drawer");
    expect(area().selectionStart).toBe("milk, bread!?".length);
    await wait(5000);
    expect(h.saves.length).toBe(2);
  });

  it("so does one that arrives between two bursts of typing, and one above the cursor moves it down", async () => {
    await type(", bread");
    await wait(400);
    await elsewhere("first\nmilk, bread");
    expect(shown()).toBe("milk, bread");
    await wait(3000);
    expect(shown()).toBe("first\nmilk, bread");
    expect(area().selectionStart).toBe(shown().length);
    await type("!");
    await wait(400);
    expect(h.note).toBe("first\nmilk, bread!");
  });

  it("shows a change that came while I typed something and took it back", async () => {
    await type("x");
    await elsewhere("milk\nPassport is in the drawer");
    await act(async () => { const e = area(); e.value = "milk"; props().onChange({ target: e, currentTarget: e }); });
    await wait(4000);
    expect(shown()).toBe("milk\nPassport is in the drawer");
    expect(h.saves).toEqual([]);
  });

  it("what's typed while the app's window is loading is kept, said not to be saved, and saved when it answers", async () => {
    h.alive = false;
    await type(" and the plumber at 14:30");
    await wait(6000);
    expect(h.note).toBe("milk");
    expect(foot()).toMatch(/^Not saved yet/);
    h.alive = true;
    await wait(3500);
    expect(h.note).toBe("milk and the plumber at 14:30");
    expect(foot()).toMatch(/^Saved/);
  });

  it("a save whose answer got lost isn't put in twice", async () => {
    h.lose = true;
    await type(", bread");
    await wait(400);
    await type(" and eggs");
    await wait(4000);
    expect(h.note).toBe("milk, bread and eggs");
    expect(foot()).toMatch(/^Saved/);
  });

  it("works with an app window still on the version before, which saves without a word", async () => {
    h.old = true;
    await type(", bread");
    await wait(2200);
    expect(h.note).toBe("milk, bread");
    expect(foot()).toMatch(/^Saved/);
  });

  it("⌘↩ takes a line that came meanwhile into the new note, and leaves what's typed after it", async () => {
    await type(", bread");
    await elsewhere("milk\nPassport is in the drawer");
    await press("Enter");
    await type("next");
    await wait(400);
    expect(h.notes).toEqual(["milk, bread\nPassport is in the drawer"]);
    expect(shown()).toBe("next");
    expect(h.note).toBe("next");
  });
});

describe("what's typed, put on the note as it is now", () => {
  const cases: [string, string, string, string, string][] = [
    ["nothing else changed", "a\nb", "a", "a", "a\nb"],
    ["it's there already", "a\nb", "a", "a\nb", "a\nb"],
    ["other lines changed", "a!\nb\nc", "a\nb\nc", "a\nb\nc!", "a!\nb\nc!"],
    ["both added at the end", "a\nmine", "a", "a\ntheirs", "a\nmine\ntheirs"],
    ["the same line, both ways", "a mine", "a", "a theirs", "a mine\na theirs"],
    ["both started on an empty note", "milk", "", "bread", "milk\nbread"],
    ["with an end of line there", "a\nmine", "a\n", "a\ntheirs\n", "a\nmine\ntheirs"],
    ["emptied elsewhere", "a\nmine", "a", "", "a\nmine"],
    ["I emptied it", "", "a", "a\ntheirs", "theirs"],
  ];
  for (const [name, typed, base, now, out] of cases) it(name, () => expect(ontoNote(typed, base, now)).toBe(out));
});
