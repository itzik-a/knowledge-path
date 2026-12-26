// Keeping the push Worker's schedule current (src/state/reminders.ts), against an in-memory stand-in for the Worker:
// what's sent for each device, what an unchanged schedule costs, what a tick removes, and whose session is whose.
process.env.TZ = "Asia/Jerusalem";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { b64url, fromB64url, openPush, readPayload } from "../shared/webpush.ts";

const noop = () => {};
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) });
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }), Notification: { permission: "granted" } });
vi.stubGlobal("Notification", { permission: "granted" });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop, toggle: noop } } });
vi.stubGlobal("location", { hash: "", origin: "https://itzik-a.github.io", pathname: "/knowledge-path/" });

async function receiver() {
  const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  return { privateKey: pair.privateKey, p256dh: b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey))), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) };
}

const URL_ = "https://push-worker.test.workers.dev/knowledge-path";
type Rem = { id: string; device: string; at: number; hash: string; payload: string };
let worker: { devices: { id: string; name: string; endpoint: string; p256dh: string; auth: string; kinds: string[]; added: number; updated: number }[]; reminders: Map<string, Rem>; posts: number; puts: number };
let me: Awaited<ReturnType<typeof receiver>>, ipad: Awaited<ReturnType<typeof receiver>>;
const ENDPOINT = "https://web.push.apple.com/me";

vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
  const path = url.slice(URL_.length + 1);
  const m = init.method ?? "GET";
  const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
  if ((init.headers as Record<string, string>).Authorization !== "Bearer k3y") return new Response("{}", { status: 401 });
  if (path === "vapid") return ok({ key: b64url(new Uint8Array(65).fill(4)) });
  if (path === "devices" && m === "GET") return ok({ devices: worker.devices });
  if (path.startsWith("devices/") && m === "PUT") {
    worker.puts++;
    const b = JSON.parse(init.body as string);
    const id = path.slice(8);
    worker.devices = [...worker.devices.filter((d) => d.id !== id), { id, ...b, added: 1, updated: 1 }];
    return ok({ created: true, reset: false });
  }
  if (path.startsWith("reminders") && m === "GET") {
    const dev = new URL(url).searchParams.get("device");
    return ok({ reminders: [...worker.reminders.values()].filter((r) => !dev || r.device === dev).map(({ payload: _, ...r }) => ({ ...r, next: r.at, urgency: "normal", ttl: 3600, tries: 0 })) });
  }
  if (path === "reminders" && m === "POST") {
    worker.posts++;
    const b = JSON.parse(init.body as string) as { add: Rem[]; remove: { id: string; device: string }[] };
    for (const r of b.remove) worker.reminders.delete(`${r.id}|${r.device}`);
    for (const r of b.add) worker.reminders.set(`${r.id}|${r.device}`, r);
    return ok({ added: b.add.length, removed: b.remove.length, total: worker.reminders.size });
  }
  return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
});

type Store = typeof import("../src/state/store.ts");
type Rems = typeof import("../src/state/reminders.ts");
let s: Store, r: Rems;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-03T10:00"));
  me = await receiver(); ipad = await receiver();
  vi.stubGlobal("navigator", {
    onLine: true, userAgent: "", platform: "", maxTouchPoints: 0,
    serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint: ENDPOINT, options: { applicationServerKey: null }, toJSON: () => ({ keys: { p256dh: me.p256dh, auth: me.auth } }) }) } }) },
  });
  worker = {
    devices: [
      { id: "me", name: "iPhone", endpoint: ENDPOINT, p256dh: me.p256dh, auth: me.auth, kinds: ["habits", "fasts", "timers", "cards", "badge"], added: 1, updated: 1 },
      { id: "ipad", name: "iPad", endpoint: "https://web.push.apple.com/ipad", p256dh: ipad.p256dh, auth: ipad.auth, kinds: ["habits", "timers"], added: 1, updated: 1 },
    ],
    reminders: new Map(), posts: 0, puts: 0,
  };
  mem.clear();
  mem.set("knowledgePath.push", JSON.stringify({ url: URL_, key: "k3y", device: "me", name: "iPhone", endpoint: ENDPOINT, kinds: ["habits", "fasts", "timers", "cards", "badge"] }));
  vi.resetModules();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
  s.writeFiles([
    { path: "Habits/Meditate.md", content: '---\nicon: 🧘\nremind: "20:30"\n---\n## Log\n\n- 2026-12-02\n' },
    { path: "Habits/Fast.md", content: "---\ntimer: true\nunit: h\ntarget: 16\ngoal: whenever\nstarted: 2026-12-03T08:00\nlength: 16\n---\n## Log\n\n" },
  ]);
  r = await import("../src/state/reminders.ts");
});

const held = (device: string) => [...worker.reminders.values()].filter((x) => x.device === device);

describe("the schedule on the Worker", () => {
  it("sends each device the reminders it chose, sealed for it, with ids that don't name the habit", async () => {
    await r.syncReminders();
    const mine = held("me"), theirs = held("ipad");
    expect(mine).toHaveLength(14 + 1); // the habit's two weeks and the fast
    expect(theirs).toHaveLength(14); // no fasts there
    expect([...worker.reminders.values()].every((x) => /^[hf]\.[A-Za-z0-9_-]{22}$/.test(x.id) && !x.id.includes("Meditate"))).toBe(true);
    const first = mine.sort((a, b) => a.at - b.at)[0];
    expect(new Date(first.at).toString()).toMatch(/Dec 03 2026 20:30/);
    const note = readPayload(new TextDecoder().decode(await openPush(fromB64url(first.payload), me)))!;
    expect(note).toMatchObject({ title: "🧘 Meditate", body: "Not done yet today", navigate: "https://itzik-a.github.io/knowledge-path/#doc/Habits/Meditate.md" });
    // the iPad's copy opens only with the iPad's key
    const forIpad = theirs.find((x) => x.id === first.id)!;
    await expect(openPush(fromB64url(forIpad.payload), me)).rejects.toThrow();
    expect(readPayload(new TextDecoder().decode(await openPush(fromB64url(forIpad.payload), ipad)))!.title).toBe("🧘 Meditate");
  });

  it("turned on after a start with them off, it sends its reminders at once", async () => {
    mem.set("knowledgePath.push", JSON.stringify({ url: URL_, key: "k3y" }));
    worker.devices = [];
    vi.resetModules();
    const s2 = await import("../src/state/store.ts");
    s2.memoryOnly();
    s2.noStamps();
    await s2.init();
    s2.writeFile("Habits/Meditate.md", '---\nicon: 🧘\nremind: "20:30"\n---\n## Log\n\n- 2026-12-02\n');
    const r2 = await import("../src/state/reminders.ts"), p = await import("../src/lib/push.ts");
    await r2.syncReminders(); // off: only the other devices are listed
    vi.stubGlobal("Notification", { permission: "granted", requestPermission: async () => "granted" });
    const sub = { endpoint: ENDPOINT, options: { applicationServerKey: null }, toJSON: () => ({ keys: { p256dh: me.p256dh, auth: me.auth } }), unsubscribe: async () => true };
    const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => sub } };
    vi.stubGlobal("navigator", { onLine: true, userAgent: "", platform: "", maxTouchPoints: 0, serviceWorker: { ready: Promise.resolve(reg), getRegistration: async () => reg } });
    await p.turnOn("iPhone");
    await r2.resyncReminders();
    expect(worker.reminders.size).toBe(14);
  });

  it("an unchanged schedule sends nothing; a tick removes that day's reminder only", async () => {
    await r.syncReminders();
    const posts = worker.posts, before = held("me").length;
    await r.syncReminders();
    expect(worker.posts).toBe(posts);
    s.writeFile("Habits/Meditate.md", '---\nicon: 🧘\nremind: "20:30"\n---\n## Log\n\n- 2026-12-03\n- 2026-12-02\n');
    await r.syncReminders();
    expect(held("me")).toHaveLength(before - 1);
    expect(held("ipad")).toHaveLength(13);
    expect(Math.min(...held("me").filter((x) => x.id.startsWith("h.")).map((x) => x.at))).toBe(new Date("2026-12-04T20:30").getTime());
  });

  it("a reminder on a note: to devices with notes on (switched on once here), gone when cleared", async () => {
    s.writeFile("Notes/Call the bank.md", "---\nremind: 2026-12-05T09:00\n---\nAbout the loan.\n");
    await r.syncReminders();
    expect(worker.devices.find((d) => d.id === "me")!.kinds).toContain("notes");
    const n = () => held("me").filter((x) => x.id.startsWith("n."));
    expect(n()).toHaveLength(1);
    expect(held("ipad").some((x) => x.id.startsWith("n."))).toBe(false);
    expect(readPayload(new TextDecoder().decode(await openPush(fromB64url(n()[0].payload), me)))).toMatchObject({ title: "Call the bank", body: "About the loan.", navigate: "https://itzik-a.github.io/knowledge-path/#doc/Notes/Call%20the%20bank.md" });
    s.writeFile("Notes/Call the bank.md", "---\nremind: 2026-12-01T09:00\n---\nAbout the loan.\n");
    await r.syncReminders();
    expect(n()).toEqual([]);
  });

  it("moves a fast's reminder when it changes, and drops it when it ends", async () => {
    await r.syncReminders();
    const fast = () => held("me").filter((x) => x.id.startsWith("f."));
    expect(fast().map((x) => x.at)).toEqual([new Date("2026-12-04T00:00").getTime()]);
    s.writeFile("Habits/Fast.md", "---\ntimer: true\nunit: h\ntarget: 16\ngoal: whenever\nstarted: 2026-12-03T08:00\nlength: 20\n---\n## Log\n\n");
    await r.syncReminders();
    expect(fast().map((x) => x.at)).toEqual([new Date("2026-12-04T04:00").getTime()]);
    s.writeFile("Habits/Fast.md", "---\ntimer: true\nunit: h\ntarget: 16\ngoal: whenever\n---\n## Log\n\n- 2026-12-03: 2\n");
    await r.syncReminders();
    expect(fast()).toEqual([]);
  });

  it("a session goes only to this device; another device's is left alone", async () => {
    worker.reminders.set("t.theirs|ipad", { id: "t.theirs", device: "ipad", at: Date.now() + 60_000, hash: "x", payload: "AA" });
    const sit = await import("../src/state/sit.ts");
    sit.startSit({ path: "Habits/Meditate.md", title: "Meditate", minutes: 15, settleSec: 0, intervalMin: 0, volume: "soft" });
    await r.syncReminders();
    const t = held("me").filter((x) => x.id.startsWith("t."));
    expect(t).toHaveLength(1);
    expect(t[0].at).toBe(Date.now() + 900_000);
    expect(readPayload(new TextDecoder().decode(await openPush(fromB64url(t[0].payload), me)))!.title).toBe("🔔 Meditate: 15 min");
    expect(held("ipad").filter((x) => x.id.startsWith("t."))).toEqual([expect.objectContaining({ id: "t.theirs" })]);
    sit.dismissSit();
    await r.syncReminders();
    expect(held("me").filter((x) => x.id.startsWith("t."))).toEqual([]);
    expect(worker.reminders.has("t.theirs|ipad")).toBe(true);
  });

  it("no flashcard reminders, even for a device that still lists the old kinds", async () => {
    const quote = "The obstacle is the way";
    const { cardKey, writeCards } = await import("../shared/cards.ts");
    s.writeFiles([
      { path: "Notes/Stoa.md", content: `Text

## Highlights

> ${quote}
` },
      { path: ".hub/cards.json", content: writeCards({ [cardKey(quote)]: { src: "Notes/Stoa.md", added: "2026-12-01", at: 1 } }) },
    ]);
    await r.syncReminders();
    expect([...worker.reminders.values()].some((x) => x.id.startsWith("c."))).toBe(false);
  });

  it("signs up again when the Worker dropped this device", async () => {
    worker.devices = worker.devices.filter((d) => d.id !== "me");
    await r.syncReminders();
    expect(worker.puts).toBe(1);
    expect(worker.devices.map((d) => d.id).sort()).toEqual(["ipad", "me"]);
    expect(held("me").length).toBeGreaterThan(0);
  });

  it("with a wrong key nothing reaches the Worker", async () => {
    mem.set("knowledgePath.push", JSON.stringify({ url: URL_, key: "nope", device: "me", kinds: ["habits"] }));
    vi.resetModules();
    const push = await import("../src/lib/push.ts");
    const r2 = await import("../src/state/reminders.ts");
    await r2.syncReminders();
    expect(r2.useReminderState).toBeDefined();
    expect(worker.reminders.size).toBe(0);
    expect(push.getPushConfig()?.key).toBe("nope");
  });
});
