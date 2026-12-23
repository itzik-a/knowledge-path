/* This device's storage failing (src/state/store.ts, src/state/db.ts): a failed read at start isn't a first run, and a
   change that couldn't be saved is saved later. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileRec } from "../src/state/db";

const rec = (path: string, content: string, dirty = false): FileRec => ({ path, content, dirty, mtime: 1, rev: 1 });
let disk: Map<string, FileRec>;
let readFails = 0, saveFails = 0;

beforeEach(() => {
  vi.resetModules();
  vi.spyOn(console, "error").mockImplementation(() => {});
  disk = new Map();
  readFails = 0; saveFails = 0;
  vi.doMock("../src/state/db", () => ({
    loadAll: async () => { if (readFails-- > 0) throw new Error("Connection to Indexed Database server lost"); return [...disk.values()]; },
    saveFiles: async (put: FileRec[], del: string[]) => {
      if (saveFails-- > 0) throw new Error("QuotaExceededError");
      for (const r of put) disk.set(r.path, r);
      for (const p of del) disk.delete(p);
    },
    reopen: () => {},
  }));
});
afterEach(() => { vi.doUnmock("../src/state/db"); vi.restoreAllMocks(); vi.useRealTimers(); });

const store = () => import("../src/state/store");
const mine = () => { disk.set("Topics/Philosophy.md", rec("Topics/Philosophy.md", "my edit, not sent yet", true)); disk.set("Notes/Mine.md", rec("Notes/Mine.md", "a new note", true)); };

describe("reading at start", () => {
  it("tries again, and opens the vault as it is", async () => {
    mine(); readFails = 2;
    const s = await store();
    expect(await s.init([0, 0, 0])).toBe(true);
    expect(s.readFile("Notes/Mine.md")).toBe("a new note");
    expect(s.getSnapshot().failed).toBeUndefined();
  });
  it("that keeps failing isn't a first run: no starter vault, nothing written, and it says so", async () => {
    mine(); readFails = 99;
    const s = await store();
    expect(await s.init([0, 0])).toBe(false);
    await s.flush();
    expect(s.allRecords()).toEqual([]);
    expect(s.getSnapshot()).toMatchObject({ ready: false, failed: "Connection to Indexed Database server lost" });
    expect(disk.get("Topics/Philosophy.md")).toMatchObject({ content: "my edit, not sent yet", dirty: true });
  });
  it("of an empty device is a first run: the starter vault", async () => {
    const s = await store();
    expect(await s.init([0])).toBe(true);
    expect(s.allRecords().length).toBeGreaterThan(5);
  });
});

describe("a save that fails", () => {
  it("is made again by itself, with the file as it is by then, and says when it works again", async () => {
    vi.useFakeTimers();
    disk.set("Notes/A.md", rec("Notes/A.md", "before"));
    disk.set("Notes/B.md", rec("Notes/B.md", "to remove"));
    const s = await store();
    await s.init();
    s.noStamps();
    const said: (string | null)[] = [];
    s.onSaveTrouble((e) => said.push(e?.message ?? null));
    saveFails = 3;
    s.writeFile("Notes/A.md", "one");
    s.removeFile("Notes/B.md");
    await vi.advanceTimersByTimeAsync(0);
    expect(disk.get("Notes/A.md")!.content).toBe("before");
    s.writeFile("Notes/A.md", "two", { lazy: true });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(disk.get("Notes/A.md")!.content).toBe("two");
    expect(disk.has("Notes/B.md")).toBe(false);
    expect(said.at(-1)).toBeNull();
    expect(said.filter((x) => x === null)).toHaveLength(1);
  });
});
