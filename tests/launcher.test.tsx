// The Mac launcher (components/Launcher.tsx) rendered with React on linkedom, the main window stood in: a key acts on
// the rows for what's typed, not on the ones still showing, and a form with something in it isn't lost (PLAN.md §55).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseHTML } from "linkedom";
import { act } from "react";
import type { Root } from "react-dom/client";
import type { LaunchItem } from "../shared/launch.ts";

const h = vi.hoisted(() => ({
  delay: 0, answers: true, ran: [] as string[], saved: [] as Record<string, unknown>[], copied: [] as string[], opened: [] as string[],
  open: { seq: 0 } as Record<string, unknown>, listeners: new Map<string, (p: unknown) => void>(), invoked: [] as string[], added: 0,
  apps: [] as { path: string; name: string }[], row: null as LaunchItem | null,
}));

vi.mock("../src/lib/native", () => ({
  isPanel: () => true,
  mac: async () => ({
    invoke: async (cmd: string) => { h.invoked.push(cmd); return cmd === "capture_take" ? h.open : null; },
    listen: async (ev: string, run: (p: unknown) => void) => { h.listeners.set(ev, run); return () => h.listeners.delete(ev); },
    emitTo: async () => {},
  }),
  // the main window's rows: they come `delay` ms after they're asked for
  launchQuery: async (q: string): Promise<LaunchItem[] | null> => {
    await new Promise((r) => setTimeout(r, h.answers ? h.delay : 2500));
    if (!h.answers) return null;
    if (h.row) return [h.row];
    const t = q.trim();
    return [{ id: t ? `new:${t}` : "go:journal", icon: "x", title: t ? `Add ${t}` : "Today's journal", actions: [{ id: "other", label: `Other ${t}` }] }, { id: "second", icon: "x", title: "Second" }, { id: "ask", icon: "x", title: `Ask Claude: ${t}` }];
  },
  launchRun: async (it: LaunchItem, action?: string) => { h.ran.push(action ? `${it.title} / ${action}` : it.title); return { ok: true, text: "Done" }; },
  launchUndo: async () => true, launchPreview: async () => null, scratchShow: async () => false,
  sendCapture: async (c: Record<string, unknown>) => { h.saved.push(c); return { id: "", ok: true, text: "Note saved" }; },
  writeClipboard: async (t: string) => { h.copied.push(t); }, wordAsk: async () => ({ words: [], model: "" }), clipAsk: async () => ({ answer: "", model: "" }),
  finRequest: async (op: string) => (op === "state" ? { lock: "open", pinLen: 0, categories: [{ id: "c-eating", name: "Eating out" }], past: [] } : (h.added++, { ok: true, text: "Added", undo: true })),
}));
vi.mock("../src/lib/update", () => ({ newVersionOut: async () => false }));
vi.mock("../src/lib/apps", () => ({ macApps: async () => h.apps, recentApps: () => [], appDo: async (p: string) => { h.opened.push(p); return null; }, appIcon: async () => null, iconNow: () => null }));

const { document, window } = parseHTML("<html><body><div id=root></div></body></html>");
Object.assign(window, { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }), setTimeout, clearTimeout });
Object.assign(globalThis, {
  document, window, HTMLElement: window.HTMLElement, HTMLInputElement: window.HTMLInputElement, HTMLTextAreaElement: window.HTMLTextAreaElement, IS_REACT_ACT_ENVIRONMENT: true,
  requestAnimationFrame: (f: () => void) => setTimeout(f, 0), localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, location: { reload() {} },
});
window.HTMLElement.prototype.scrollIntoView = () => {};
Object.assign(document, { oninput: null }); // React looks for it when it loads, and works around its absence badly
(window.HTMLInputElement.prototype as unknown as { select: () => void }).select = () => {};

const { createRoot } = await import("react-dom/client");
const { Launcher } = await import("../src/components/Launcher.tsx");
const wait = (ms = 5) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const el = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as unknown as T;
const key = (target: string, k: string, meta = false) => act(async () => { el(target).dispatchEvent(Object.assign(new window.Event("keydown", { bubbles: true, cancelable: true }), { key: k, metaKey: meta, ctrlKey: false }) as never); });
/** Typing, as React hears it. */
const type = (target: string, text: string) => act(async () => {
  const e = el<HTMLInputElement>(target);
  const props = e[Object.keys(e).find((x) => x.startsWith("__reactProps$")) as keyof typeof e] as unknown as { onChange: (ev: unknown) => void };
  e.value = text;
  props.onChange({ target: e, currentTarget: e });
});
const FIELD = ".launcher-search input", NOTE = ".qc textarea";
/** The shortcut opens the window again. */
const reopen = (intent?: { kind: string; params: Record<string, string> }) => act(async () => { h.open = { seq: (h.open.seq as number) + 1, clip: null, intent: intent ?? null }; h.listeners.get("kp:capture")?.(null); await new Promise((r) => setTimeout(r, 5)); });
const rows = () => [...document.querySelectorAll("#launcher-results li")].map((x) => x.textContent ?? "");

let root: Root;
beforeEach(async () => {
  Object.assign(h, { delay: 0, answers: true, ran: [], saved: [], copied: [], opened: [], invoked: [], open: { seq: 1 }, added: 0, apps: [], row: null });
  root = createRoot(el("#root"));
  await act(async () => { root.render(<Launcher />); });
  await wait();
});
afterEach(() => { act(() => root.unmount()); });

describe("keys and the rows for what's typed", () => {
  it("↩ waits for them instead of running the row still showing", async () => {
    await type(FIELD, "buy ri"); await wait();
    expect(rows()[0]).toContain("Add buy ri");
    h.delay = 40;
    await type(FIELD, "buy rice");
    await key(FIELD, "Enter");
    expect(h.ran).toEqual([]);
    await wait(60);
    expect(h.ran).toEqual(["Add buy rice"]);
    await wait(30);
    expect(h.ran).toHaveLength(1);
  });
  it("so do ⌘↩ and ⌘K", async () => {
    h.delay = 40;
    await type(FIELD, "why");
    await key(FIELD, "Enter", true);
    await wait(60);
    expect(h.ran).toEqual(["Ask Claude: why"]);
    await type(FIELD, "why not"); await key(FIELD, "k", true);
    expect(el(".launcher-menu")).toBeNull();
    await wait(60);
    expect(el(".launcher-menu").textContent).toBe("Other why not");
  });
  it("typing on, or Esc, takes it back", async () => {
    h.delay = 40;
    await type(FIELD, "buy ri"); await key(FIELD, "Enter"); await type(FIELD, "buy ric"); await wait(60);
    await type(FIELD, "buy rice"); await key(FIELD, "Enter"); await key(FIELD, "Escape"); await wait(60);
    expect(h.ran).toEqual([]);
  });
  it("a row chosen with the arrows runs as it's seen; an answer and an app need no other window", async () => {
    await type(FIELD, "buy ri"); await wait();
    h.delay = 40;
    await type(FIELD, "buy rice"); await key(FIELD, "ArrowDown"); await key(FIELD, "Enter");
    expect(h.ran).toEqual(["Second"]);
    await wait(60);
    await type(FIELD, "12*12"); await key(FIELD, "Enter");
    expect(h.copied).toEqual(["144"]);
    h.apps = [{ path: "/Applications/Safari.app", name: "Safari" }];
    await reopen();
    h.answers = false; // the main window is still starting
    await type(FIELD, "safari"); await key(FIELD, "Enter");
    expect(h.opened).toEqual([]);
    await wait(350);
    expect(h.opened).toEqual(["/Applications/Safari.app"]);
  });
  it("Tab takes what's typed into the form at once", async () => {
    h.delay = 40;
    await type(FIELD, "a thought"); await key(FIELD, "Tab");
    await key(NOTE, "Enter", true); await wait(); // (linkedom doesn't show a textarea's first text, so by what's saved)
    expect(h.saved).toMatchObject([{ mode: "note", note: "a thought" }]);
  });
});

describe("a form with something in it", () => {
  const openForm = async (text: string) => { await type(FIELD, "a thought"); await key(FIELD, "Tab"); await wait(); if (text !== "a thought") await type(NOTE, text); };
  it("is still there when the window is opened again, and can be saved", async () => {
    await openForm("a thought, and more");
    await reopen();
    expect(el<HTMLTextAreaElement>(NOTE).value).toBe("a thought, and more");
    expect(el(".qc-actions").textContent).toContain("not saved yet");
    await key(NOTE, "Enter", true); await wait();
    expect(h.saved).toMatchObject([{ mode: "note", note: "a thought, and more" }]);
    expect(el(FIELD)).toBeTruthy();
  });
  it("starts again once saved, and when only the clipboard's link was in it", async () => {
    await openForm("a thought, and more");
    await key(NOTE, "Enter", true); await wait();
    await reopen();
    expect(el(FIELD)).toBeTruthy();
    expect(el<HTMLInputElement>(FIELD).value).toBe("");
  });
  it("Esc says it isn't saved first, and goes back the second time", async () => {
    await openForm("a thought, and more");
    await key(NOTE, "Escape");
    expect(el<HTMLTextAreaElement>(NOTE).value).toBe("a thought, and more");
    expect(el(".qc-actions").textContent).toContain("Esc again discards it");
    await type(NOTE, "a thought, and still more");
    await key(NOTE, "Escape");
    expect(el(NOTE)).toBeTruthy();
    await key(NOTE, "Escape"); await wait();
    expect(el(NOTE)).toBeNull();
    expect(h.saved).toEqual([]);
  });
  it("Esc goes back at once when it holds only what's still in the search", async () => {
    await openForm("a thought");
    await key(NOTE, "Escape"); await wait();
    expect(el<HTMLInputElement>(FIELD).value).toBe("a thought");
  });
  it("a link from elsewhere waits for it, then comes with its own text", async () => {
    await openForm("a thought, and more");
    await reopen({ kind: "note", params: { text: "From a shortcut" } });
    expect(el<HTMLTextAreaElement>(NOTE).value).toBe("a thought, and more");
    await key(NOTE, "Enter", true); await wait(10);
    expect(h.saved).toHaveLength(1);
    await key(NOTE, "Escape"); // it's nowhere else, so it's asked about too
    await key(NOTE, "Enter", true); await wait();
    expect(h.saved[1]).toMatchObject({ mode: "note", note: "From a shortcut" });
  });
  it("an expense changed and not added yet is kept as well", async () => {
    await type(FIELD, "45 coffee"); await wait();
    h.row = { id: "fin:expense", icon: "x", title: "Add an expense", arg: JSON.stringify({ amount: 45, currency: "ILS", note: "coffee" }) };
    await type(FIELD, "45 coffee "); await wait();
    await key(FIELD, "Enter"); await wait();
    const what = ".expense-row input.grow";
    await reopen(); // nothing changed in it: a clean search
    expect(el(what)).toBeNull();
    await type(FIELD, "45 coffee"); await wait(); await key(FIELD, "Enter"); await wait();
    await type(what, "coffee and cake");
    await reopen();
    expect(el<HTMLInputElement>(what).value).toBe("coffee and cake");
    await key(".expense-view", "Enter"); await wait();
    expect(h.added).toBe(1);
    await reopen();
    expect(el(what)).toBeNull();
  });
});
