// A kind added after a device was set up (notes, PLAN.md §20) is switched on there once; one switched off stays off.
import { beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
const KEY = "knowledgePath.push";
const load = async (v: unknown) => { mem.set(KEY, JSON.stringify(v)); vi.resetModules(); return (await import("../src/lib/push.ts")).getPushConfig()!; };

beforeEach(() => mem.clear());

describe("kinds added later", () => {
  it("a device set up before note reminders gets them", async () => {
    const c = await load({ url: "https://x/knowledge-path", key: "k", device: "d", kinds: ["fasts", "habits", "cards", "timers", "badge"] });
    expect(c.kinds).toEqual(["fasts", "habits", "timers", "notes"]);
  });
  it("once: switched off afterwards, it stays off", async () => {
    const c = await load({ url: "https://x/knowledge-path", key: "k", device: "d", kinds: ["fasts"], known: ["fasts", "halfway", "habits", "cards", "notes", "timers", "badge"] });
    expect(c.kinds).toEqual(["fasts"]);
  });
  it("a new device starts with the defaults", async () => {
    const c = await load({ url: "https://x/knowledge-path", key: "k" });
    expect(c.kinds).toContain("notes");
    expect(c.kinds).not.toContain("halfway");
    expect(c.kinds).not.toContain("cards");
    expect(c.kinds).not.toContain("badge");
  });
  it("flashcards and the icon badge are dropped from a device that had them", async () => {
    const c = await load({ url: "https://x/knowledge-path", key: "k", device: "d", kinds: ["fasts", "cards", "notes", "badge"], known: ["fasts", "halfway", "habits", "cards", "notes", "timers", "badge"] });
    expect(c.kinds).toEqual(["fasts", "notes"]);
  });
});
