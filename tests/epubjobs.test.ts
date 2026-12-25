/* Following the EPUBs the sync service makes (src/state/epubjobs.ts), with the service stood in: one asked for goes on
   without the app, is offered when the app is opened again, and is forgotten only once it's really saved. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EpubJob } from "../src/state/epubjobs";

const URL1 = "https://rsarchive.org/Lectures/GA233/";
const job = (o: Partial<EpubJob> = {}): EpubJob => ({ id: "e1", url: URL1, title: "World History", state: "making", what: "chapters", done: 2, total: 9, file: null, size: 0, chapters: 0, missing: 0, error: null, ...o });
const READY = job({ state: "ready", what: null, file: "World History (GA 233).epub", size: 3, chapters: 9 });
const h = vi.hoisted(() => ({ active: true, offline: false, jobs: [] as unknown[], calls: [] as string[], handed: [] as File[], hand: async (): Promise<boolean> => true }));

vi.mock("../src/lib/handover", () => ({ handOver: async (f: File) => { const ok = await h.hand(); if (ok) h.handed.push(f); return ok; } }));
vi.mock("../src/state/hubsync", () => {
  class HubError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
  return {
    HubError, hubActive: () => h.active, signedIn: () => h.active,
    hubApi: () => async (method: string, path: string, body?: { url: string }) => {
      if (h.offline) throw new HubError("Can't reach the sync service", 0);
      h.calls.push(`${method} ${path}`);
      const list = h.jobs as EpubJob[];
      if (method === "GET" && path === "/epubs") return { epubs: structuredClone(list) };
      if (method === "POST") { const j = { ...job({ state: "waiting", title: null, done: 0, total: 0, what: null }), url: body!.url }; h.jobs = [j]; return j; }
      const id = path.split("/")[2];
      if (!list.some((j) => j.id === id)) throw new HubError("no such EPUB", 404);
      if (method === "DELETE") { h.jobs = list.filter((j) => j.id !== id); return { ok: true }; }
      return new Uint8Array([80, 75, 3]);
    },
  };
});

let m: typeof import("../src/state/epubjobs"), toast: typeof import("../src/lib/toast");
/** The app opened afresh: nothing in memory. */
async function open(hash = "#library") {
  vi.resetModules();
  vi.stubGlobal("location", { hash });
  m = await import("../src/state/epubjobs");
  toast = await import("../src/lib/toast");
}
beforeEach(async () => {
  vi.useFakeTimers();
  Object.assign(h, { active: true, offline: false, jobs: [], calls: [], handed: [], hand: async () => true });
  vi.stubGlobal("window", { setTimeout, clearTimeout });
  vi.stubGlobal("document", { visibilityState: "visible" });
  await open();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("an EPUB the service makes", () => {
  it("is asked for once and followed until it's ready, then offered with its file at hand", async () => {
    await Promise.all([m.makeEpub(`${URL1}#p3`), m.makeEpub(URL1)]);
    expect(h.calls).toEqual(["POST /epubs"]);
    expect(m.epubFor(`${URL1}#p9`)).toMatchObject({ state: "waiting" });
    h.jobs = [job()];
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.epubFor(URL1)).toMatchObject({ state: "making", done: 2, total: 9 });
    expect(toast.currentToast()).toBeNull();
    h.jobs = [READY];
    await vi.advanceTimersByTimeAsync(3000);
    expect(toast.currentToast()).toMatchObject({ text: "World History is ready", action: { label: "Save" } });
    const n = h.calls.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(h.calls).toHaveLength(n); // nothing left to follow
  });

  it("is offered when the app opens again, saved from the tap, and only then forgotten", async () => {
    h.jobs = [READY];
    await m.refreshEpubs();
    h.hand = async () => false; // the share sheet cancelled
    toast.currentToast()!.action!.run();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.jobs).toHaveLength(1);
    expect(m.epubFor(URL1)).toBeDefined();
    h.hand = async () => { throw new Error("no"); };
    await m.saveEpub(READY);
    expect(toast.currentToast()!.text).toBe("Couldn't save it: no");
    expect(h.jobs).toHaveLength(1);
    h.hand = async () => true;
    await m.saveEpub(READY);
    expect(h.handed.map((f) => [f.name, f.type, f.size])).toEqual([["World History (GA 233).epub", "application/epub+zip", 3]]);
    expect(h.jobs).toEqual([]);
    expect(m.epubFor(URL1)).toBeUndefined();
  });

  it("isn't offered again when it was saved offline: the service is told at the next look", async () => {
    h.jobs = [READY];
    await m.refreshEpubs();
    h.offline = true;
    await m.saveEpub(READY);
    expect(m.epubFor(URL1)).toBeUndefined();
    h.offline = false;
    await m.refreshEpubs();
    expect(h.jobs).toEqual([]);
    expect(m.epubFor(URL1)).toBeUndefined();
  });

  it("needs no toast on Home, which shows it, and shows nothing without the sync service", async () => {
    await open("#home");
    h.jobs = [READY];
    await m.refreshEpubs();
    expect(m.epubFor(URL1)).toBeDefined();
    expect(toast.currentToast()).toBeNull();
    h.active = false;
    await m.refreshEpubs();
    expect(m.epubFor(URL1)).toBeUndefined();
  });

  it("says so when it can't be started", async () => {
    h.offline = true;
    await m.makeEpub(URL1);
    expect(toast.currentToast()!.text).toBe("Couldn't start the EPUB: Can't reach the sync service");
    expect(m.epubFor(URL1)).toBeUndefined();
  });
});
