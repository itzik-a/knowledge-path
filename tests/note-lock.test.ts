/* The PIN lock for locked notes (src/lib/notelock.ts, src/state/privacy.ts, PLAN.md §58), on a made-up vault with a made-up
   disk: what's on it is never readable, the PIN and the passphrase bring every copy back, and whatever stops halfway
   loses nothing. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileRec } from "../src/state/db";
import { isSealed, isSealedSketch, openFile, sealFile } from "../shared/private.ts";
import { serializeSketch } from "../shared/sketch.ts";

const noop = () => {};
const h = vi.hoisted(() => ({
  meta: new Map<string, unknown>(), disk: new Map<string, FileRec>(), ls: new Map<string, string>(),
  failSave: false, failRead: 0, writes: [] as string[], on: {} as Record<string, (() => void)[]>, visible: true,
}));
const listen = (t: string, f: () => void) => { (h.on[t] ??= []).push(f); };
vi.stubGlobal("localStorage", { getItem: (k: string) => h.ls.get(k) ?? null, setItem: (k: string, v: string) => void h.ls.set(k, v), removeItem: (k: string) => void h.ls.delete(k) });
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: listen, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", {
  addEventListener: listen, removeEventListener: noop, hasFocus: () => h.visible, get visibilityState() { return h.visible ? "visible" : "hidden"; },
  documentElement: { classList: { add: noop, remove: noop, toggle: noop } },
});
vi.stubGlobal("location", { hash: "", origin: "https://hub.test", hostname: "hub.test", pathname: "/", reload: noop });
vi.mock("../src/state/db", () => ({
  getMeta: async (k: string) => { if (h.failRead > 0) { h.failRead--; throw new Error("closed"); } return h.meta.get(k); },
  setMeta: async (k: string, v: unknown) => { h.meta.set(k, v); },
  loadAll: async () => [...h.disk.values()],
  saveFiles: async (put: FileRec[], del: string[]) => {
    if (h.failSave) throw new Error("disk full");
    for (const r of put) { h.disk.set(r.path, r); h.writes.push(JSON.stringify(r)); }
    for (const p of del) h.disk.delete(p);
  },
  allBlobs: async () => [], getBlob: async () => undefined, putBlob: async () => {}, deleteBlob: async () => {}, reopen: noop,
}));
vi.setConfig({ testTimeout: 20_000 });
// the PIN's key takes 600,000 rounds, slow on purpose: a few here, counted, so the tests don't take minutes
const bits = crypto.subtle.deriveBits.bind(crypto.subtle);
const rounds = new Set<number>();
vi.spyOn(crypto.subtle, "deriveBits").mockImplementation(((alg: Pbkdf2Params, key: CryptoKey, n: number) => {
  if (n === 256 && alg.hash === "SHA-256" && alg.iterations > 1) { rounds.add(alg.iterations); return bits({ ...alg, iterations: 10 }, key, n); }
  return bits(alg, key, n);
}) as typeof bits);

const PASS = "a long passphrase", PIN = "482915";
const text = (body: string, lock = true) => `---\ntitle: Diagnosis\n${lock ? "private: true\n" : ""}---\n${body}\n`;
const rec = (r: Partial<FileRec> & { path: string; content: string }): FileRec => ({ dirty: false, mtime: 1, rev: 1, ...r });
const drawing = serializeSketch({ width: 1000, height: 300, strokes: [{ d: "M1 2L3 4Z", fill: "#1D1B1A" }] } as never);
const readable = () => /SECRET|Diagnosis|M1 2L3 4Z/.test(JSON.stringify([...h.disk.values()]));

const FILES = () => [
  rec({ path: "Notes/Locked 0a1b2c3d.md", content: text("SECRET now ![[Sketch 1.svg]]"), base: text("SECRET before"), baseSha: "a.1", sent: text("SECRET sent"), dirty: true }),
  rec({ path: "Notes/Gone.md", content: text("SECRET deleted"), base: text("SECRET deleted"), baseSha: "g.1", dirty: true, deleted: true }),
  rec({ path: "Sketches/Sketch 1.svg", content: drawing, base: drawing, baseSha: "s.1" }),
  rec({ path: "Notes/Open.md", content: "not locked\n", base: "not locked\n", baseSha: "o.1" }),
];

/** The app opened: what's in memory is new, the disk and its settings stay. */
async function open() {
  vi.resetModules();
  h.on = {};
  const pass = await import("../src/lib/passphrase");
  await pass.loadPassphrase();
  const s = await import("../src/state/store");
  await s.init([0]);
  s.noStamps();
  const privacy = await import("../src/state/privacy");
  await privacy.startNoteLock();
  return { s, pass, privacy, lock: await import("../src/lib/notelock") };
}
/** The same, with these files and the passphrase on the device. */
async function start(...files: FileRec[]) {
  h.disk = new Map((files.length ? files : FILES()).map((f) => [f.path, f]));
  const a = await open();
  await a.pass.savePassphrase(PASS);
  return a;
}
beforeEach(() => { h.meta.clear(); h.ls.clear(); h.disk.clear(); h.writes = []; h.failSave = false; h.failRead = 0; h.visible = true; vi.useRealTimers(); });

describe("turning the PIN lock on", () => {
  it("encrypts every copy on the disk, keeps the notes open, and leaves nothing that opens them without the PIN", async () => {
    const { s, privacy, lock } = await start();
    expect(readable()).toBe(true);
    expect(await privacy.turnOnNoteLock(PASS, PIN)).toBe(true);
    expect(readable()).toBe(false);
    expect(h.disk.get("Notes/Open.md")!.content).toBe("not locked\n");
    expect(isSealedSketch(h.disk.get("Sketches/Sketch 1.svg")!.content)).toBe(true);
    expect(s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
    expect(lock.noteLock()).toBe("open");
    expect(h.meta.get("passKeys")).toBeNull();
    const all = JSON.stringify([[...h.meta], [...h.ls]]);
    expect(all).not.toContain(PASS);
    expect(all).not.toContain(PIN);
    expect([...rounds]).toEqual([600_000]);
  });
  it("wants this device's passphrase, and changes nothing without it", async () => {
    const { privacy, lock } = await start();
    expect(await privacy.turnOnNoteLock("another passphrase", PIN)).toBe(false);
    expect(lock.noteLock()).toBe("off");
    expect(h.meta.get("noteLock")).toBeUndefined();
    expect(readable()).toBe(true);
  });
  it("is as before when the disk can't take it", async () => {
    const { s, privacy, lock, pass } = await start();
    h.failSave = true;
    await expect(privacy.turnOnNoteLock(PASS, PIN)).rejects.toThrow();
    h.failSave = false;
    expect(lock.noteLock()).toBe("off");
    expect(pass.getPassphrase()).not.toBeNull();
    await s.flush();
    const b = await open(); // no PIN asked, all there
    expect(b.lock.noteLock()).toBe("off");
    expect(b.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
  });
  it("cut short after the record is made: the next start asks for the PIN and encrypts the rest", async () => {
    const a = await start();
    await a.lock.makeNoteLock(PASS, PIN); // and the app is closed there
    const b = await open();
    expect(b.lock.noteLock()).toBe("locked");
    expect(b.pass.getPassphrase()).toBeNull();
    await b.privacy.unlockByPin(PIN);
    await b.s.flush();
    expect(b.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
    expect(readable()).toBe(false);
  });
});

describe("opening and locking", () => {
  it("starts locked, and the PIN brings every copy back as it was", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    const { s, privacy, pass } = await open();
    expect(isSealed(s.readFile("Notes/Locked 0a1b2c3d.md")!)).toBe(true);
    expect(s.getIndex().docs.get("Notes/Locked 0a1b2c3d.md")).toMatchObject({ title: "Locked note", sealed: true, body: "" });
    expect(pass.getPassphrase()).toBeNull();
    await privacy.unlockByPin(PIN);
    expect(s.getRecord("Notes/Locked 0a1b2c3d.md")).toMatchObject({ content: text("SECRET now ![[Sketch 1.svg]]"), base: text("SECRET before"), sent: text("SECRET sent"), dirty: true, baseSha: "a.1" });
    expect(s.readFile("Sketches/Sketch 1.svg")).toBe(drawing);
    expect(readable()).toBe(false); // opening writes nothing readable
  });
  it("storage that fails for a moment at the start isn't taken for no lock", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    h.failRead = 1;
    expect((await open()).lock.noteLock()).toBe("locked");
  });
  it("what's typed is never on the disk readable, nor a sketch put into a locked note", async () => {
    const { s, privacy } = await start(...FILES(), rec({ path: "Sketches/Sketch 2.svg", content: drawing, base: drawing, baseSha: "s.2" }));
    await privacy.turnOnNoteLock(PASS, PIN);
    h.writes = [];
    s.writeFile("Notes/Locked 0a1b2c3d.md", text("SECRET typed ![[Sketch 2.svg]]"), { lazy: true });
    await s.flush();
    expect(h.writes.length).toBe(2);
    expect(h.writes.join()).not.toMatch(/SECRET|M1 2L3 4Z/);
    expect(isSealedSketch(h.disk.get("Sketches/Sketch 2.svg")!.content)).toBe(true);
  });
  it("Lock now: nothing readable in memory, and what comes late from an open editor doesn't overwrite the note", async () => {
    const { s, privacy, pass, lock } = await start();
    await privacy.turnOnNoteLock(PASS, PIN);
    s.writeFile("Notes/Locked 0a1b2c3d.md", text("SECRET last words"), { lazy: true });
    await privacy.lockNotes();
    expect(lock.noteLock()).toBe("locked");
    expect(pass.getPassphrase()).toBeNull();
    expect(JSON.stringify(s.allRecords().filter((r) => r.path !== "Sketches/Sketch 1.svg"))).not.toMatch(/SECRET|Diagnosis/);
    s.writeFile("Notes/Locked 0a1b2c3d.md", text(""));
    s.writeFiles([{ path: "Notes/Locked 0a1b2c3d.md", content: text("") }]);
    await privacy.unlockByPin(PIN);
    expect(s.readFile("Notes/Locked 0a1b2c3d.md")).toBe(text("SECRET last words"));
  });
  it("locks after 5 minutes away, not before", async () => {
    const { privacy, lock } = await start();
    await privacy.turnOnNoteLock(PASS, PIN);
    const go = (visible: boolean) => { h.visible = visible; h.on.visibilitychange.forEach((f) => f()); };
    const at = Date.now(), now = vi.spyOn(Date, "now");
    now.mockReturnValue(at); go(false); now.mockReturnValue(at + 4 * 60_000); go(true);
    await lock.lockingNow();
    expect(lock.noteLock()).toBe("open");
    go(false); now.mockReturnValue(at + 9 * 60_000 + 1); go(true);
    await lock.lockingNow();
    expect(lock.noteLock()).toBe("locked");
    now.mockRestore();
  });
  it("locking a note while they're locked asks for the PIN and touches nothing", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    const { s, privacy } = await open();
    expect(await privacy.setPrivate("Notes/Open.md", true)).toBe("Notes/Open.md");
    expect(s.readFile("Notes/Open.md")).toBe("not locked\n");
    expect((await import("../src/lib/sheets")).currentSheet()).toEqual({ kind: "private", then: "Notes/Open.md" });
  });
});

describe("a wrong PIN", () => {
  it("counts, also over restarts; the tenth takes the PIN away and the passphrase still opens everything", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    let a = await open();
    for (let i = 1; i <= 9; i++) {
      await expect(a.privacy.unlockByPin("111112")).rejects.toMatchObject({ left: 10 - i });
      if (i === 5) a = await open();
    }
    expect(a.lock.lockView().left).toBe(1);
    await expect(a.privacy.unlockByPin("111112")).rejects.toMatchObject({ left: 0 });
    a = await open();
    expect(a.lock.lockView().pin).toBe(false);
    await expect(a.privacy.unlockByPin(PIN)).rejects.toThrow(); // the right one is too late
    expect(await a.privacy.unlockByPassphrase("not that")).toBe(false);
    expect(a.lock.noteLock()).toBe("locked");
    expect(await a.privacy.unlockByPassphrase(PASS)).toBe(true);
    expect(a.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
    expect(a.lock.needsPin()).toBe(true);
    expect(await a.privacy.turnOnNoteLock(PASS, "730164")).toBe(true);
    a = await open();
    await a.privacy.unlockByPin("730164");
    expect(a.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
  });
  it("a right one starts the count again", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    const a = await open();
    await expect(a.privacy.unlockByPin("111112")).rejects.toMatchObject({ left: 9 });
    await a.privacy.unlockByPin(PIN);
    expect(a.lock.lockView().left).toBe(10);
  });
  it("the record alone doesn't open with the right PIN: it takes this device's secret too", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    h.ls.set("knowledgePath.noteLock", btoa("x".repeat(32)));
    await expect((await open()).privacy.unlockByPin(PIN)).rejects.toMatchObject({ left: 9 });
  });
});

describe("changing and turning off", () => {
  it("a new PIN takes the old one's place", async () => {
    const a = await start();
    await a.privacy.turnOnNoteLock(PASS, PIN);
    await expect(a.lock.changeNotePin("999990", "730164")).rejects.toMatchObject({ left: 9 });
    await a.lock.changeNotePin(PIN, "730164");
    const b = await open();
    await expect(b.privacy.unlockByPin(PIN)).rejects.toThrow("Wrong PIN");
    await b.privacy.unlockByPin("730164");
    expect(b.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
  });
  it("a new passphrase: what's on the disk opens with it, by the same PIN", async () => {
    const a = await start();
    await a.privacy.turnOnNoteLock(PASS, PIN);
    await a.privacy.changePassphrase("another passphrase");
    await a.s.flush();
    expect(await openFile(h.disk.get("Notes/Locked 0a1b2c3d.md")!.content, "another passphrase")).toContain("SECRET now");
    const b = await open();
    await b.privacy.unlockByPin(PIN);
    expect(b.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
    expect(b.privacy.sealedHere()).toHaveLength(0);
  });
  it("a passphrase changed on another device: typing it opens the notes it brought", async () => {
    await (await start()).privacy.turnOnNoteLock(PASS, PIN);
    const a = await open();
    a.s.applyRemote([{ path: "Notes/New.md", content: await sealFile(text("SECRET from there"), "another passphrase"), sha: "n.1" }]);
    expect(await a.privacy.unlockByPassphrase("another passphrase")).toBe(true);
    expect(a.s.readFile("Notes/New.md")).toContain("SECRET from there");
  });
  it("off: as it was before, after the PIN; a start in the middle of it opens them too", async () => {
    const a = await start();
    await a.privacy.turnOnNoteLock(PASS, PIN);
    const sealed = new Map(h.disk);
    await expect(a.privacy.turnOffNoteLock("111112")).rejects.toThrow("Wrong PIN");
    expect(a.lock.noteLock()).toBe("open");
    await a.privacy.turnOffNoteLock(PIN);
    expect(h.disk.get("Notes/Locked 0a1b2c3d.md")!.content).toContain("SECRET now");
    h.disk = sealed; // closed before the notes were written again
    const b = await open();
    expect(b.lock.noteLock()).toBe("off");
    expect(b.s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET now");
  });
});

describe("what's left of the food log", () => {
  it("goes only when asked, and Undo brings it back", async () => {
    const day = "Nutrition/2026/2026-12-25.md", me = "Nutrition/Me.md", foods = ".hub/nutrition/foods.json";
    const locked = (path: string, sha: string) => rec({ path, content: "---\nprivate: true\n---\n## Lunch\n- 100 g tofu\n", baseSha: sha });
    const { s, privacy } = await start(...FILES(), locked(day, "f.1"), locked(me, "f.2"), rec({ path: foods, content: "{}", baseSha: "f.3" }));
    const food = await import("../src/state/foodlog");
    await privacy.turnOnNoteLock(PASS, PIN);
    expect(food.foodFiles().sort()).toEqual([foods, day, me].sort());
    const undo = food.deleteFoodLog();
    expect(food.foodFiles()).toEqual([]);
    expect(s.readFile("Notes/Locked 0a1b2c3d.md")).toContain("SECRET");
    undo();
    expect(s.readFile(day)).toContain("tofu");
    expect(food.foodFiles()).toHaveLength(3);
  });
});
