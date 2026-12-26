// Shared links waiting on the sync service (src/jobs/inbox.ts): filed once, even when taking them off it fails.
import { beforeEach, describe, expect, it, vi } from "vitest";

const noop = () => {};
const mem = new Map<string, string>();
const h = vi.hoisted(() => ({ items: [] as { id: string; at: number; url: string }[], failDelete: false }));
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop } } });
vi.stubGlobal("location", { hash: "" });
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.mock("../src/state/hubsync", () => ({
  hubActive: () => true,
  hubApi: () => async (method: string, path: string) => {
    if (method === "GET") return { items: [...h.items] };
    if (h.failDelete) throw new Error("offline");
    h.items = h.items.filter((i) => path !== `/inbox/${i.id}`);
    return {};
  },
}));

let s: typeof import("../src/state/store.ts"), inbox: typeof import("../src/jobs/inbox.ts");
beforeEach(async () => {
  vi.resetModules();
  mem.clear();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
  inbox = await import("../src/jobs/inbox.ts");
});

describe("the capture inbox", () => {
  it("files a link once, though the service still has it", async () => {
    const saved = () => s.allRecords().filter((r) => r.path.startsWith("Resources/") && r.content.includes(".example/x")).length;
    h.items = [{ id: "a", at: 1, url: "https://one.example/x" }, { id: "b", at: 2, url: "https://two.example/x" }];
    h.failDelete = true;
    await inbox.fileInbox();
    expect(saved()).toBe(1); // the other waits for the connection
    h.failDelete = false;
    await inbox.fileInbox();
    expect(saved()).toBe(2);
    expect(h.items).toEqual([]);
    expect(mem.has("knowledgePath.inboxFiled")).toBe(false);
  });
});
