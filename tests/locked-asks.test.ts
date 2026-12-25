/* A locked note's text never leaves for Claude or Google (PLAN.md §55): not by Explain, flashcards, a summary or
   Listen with Google voices, and the clips made of a note go when it's locked. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileRec } from "../src/state/db";
import { buildIndex, parseDoc } from "../shared/index.ts";
import { canMakeCards, cardSource } from "../shared/cardmaker.ts";

const noop = () => {};
const h = vi.hoisted(() => ({ asked: [] as string[], google: [] as string[], spoken: [] as { text: string; voice?: string }[], clips: new Map<string, unknown>(), local: new Map<string, string>(), voices: [] as unknown[] }));
vi.stubGlobal("localStorage", { getItem: (k: string) => h.local.get(k) ?? null, setItem: (k: string, v: string) => void h.local.set(k, v), removeItem: (k: string) => void h.local.delete(k) });
vi.stubGlobal("SpeechSynthesisUtterance", class { voice?: { name: string }; onend?: () => void; text: string; constructor(text: string) { this.text = text; } });
vi.stubGlobal("window", {
  setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }),
  speechSynthesis: { getVoices: () => h.voices, cancel: noop, speak: (u: { text: string; voice?: { name: string }; onend?: () => void }) => { h.spoken.push({ text: u.text, voice: u.voice?.name }); queueMicrotask(() => u.onend?.()); } },
});
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop, toggle: noop } } });
vi.stubGlobal("location", { hash: "", origin: "https://hub.test", pathname: "/" });
vi.stubGlobal("indexedDB", {});
vi.mock("idb", () => ({ openDB: async () => ({
  get: async (_: string, k: string) => h.clips.get(k), put: async (_: string, v: { k: string }) => void h.clips.set(v.k, v), delete: async (_: string, k: string) => void h.clips.delete(k),
  getAllKeys: async () => [...h.clips.keys()], count: async () => h.clips.size, clear: async () => h.clips.clear(),
}) }));
vi.mock("../src/state/db", () => ({
  getMeta: async () => undefined, setMeta: async () => {}, loadAll: async () => [], saveFiles: async () => {},
  allBlobs: async () => [], getBlob: async () => undefined, putBlob: async () => {}, deleteBlob: async () => {}, reopen: noop,
}));
vi.mock("../src/lib/claude", async (orig) => ({
  ...(await orig<typeof import("../src/lib/claude")>()), claudeKey: () => "sk-ant-test",
  claudeClient: async () => { h.asked.push("claude"); throw new Error("asked Claude"); },
}));

const rec = (path: string, content: string): FileRec => ({ path, content, dirty: false, mtime: 1, rev: 1 });
const LOCKED = "---\nprivate: true\ntitle: Diagnosis\n---\nWhat the doctor said.\n";
const OPEN = "An open note.\n";
const LINK = (lock: string) => `---\n${lock}type: article\nurl: https://example.com/a\nsummary: What the page says about itself.\n---\n`;

async function start() {
  const s = await import("../src/state/store");
  await s.init([0]);
  s.noStamps();
  s.writeFiles([rec("Notes/Locked 0a1b2c3d.md", LOCKED), rec("Notes/Open.md", OPEN), rec("Resources/Locked link.md", LINK("private: true\n")), rec("Resources/Link.md", LINK(""))]);
  return s;
}
const settle = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); };
beforeEach(() => { vi.resetModules(); h.asked = []; h.google = []; h.spoken = []; h.clips.clear(); h.local.clear(); h.voices = []; });

describe("a locked note and Claude", () => {
  it("Explain refuses its passages", async () => {
    await start();
    const { explainHere } = await import("../src/state/explain");
    const x = { title: "t", quote: "the doctor", mode: "explain" as const };
    await expect(explainHere("Notes/Locked 0a1b2c3d.md", x, noop)).rejects.toThrow("Locked notes aren't sent to Claude");
    expect(h.asked).toEqual([]);
    await expect(explainHere("Notes/Open.md", x, noop)).rejects.toThrow("asked Claude"); // (an open one is asked about)
  });
  it("no flashcards are made from it", () => {
    const files: Record<string, string> = { "Notes/Locked 0a1b2c3d.md": LOCKED, "Notes/Open.md": OPEN };
    const ix = buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)])));
    const d = ix.docs.get("Notes/Locked 0a1b2c3d.md")!;
    expect(d.sealed).toBeFalsy(); // readable on this device
    expect(canMakeCards(d)).toBe(false);
    expect(cardSource(ix, d, (p) => files[p])).toBeNull();
    expect(canMakeCards(ix.docs.get("Notes/Open.md"))).toBe(true);
  });
  it("a locked link isn't summarised", async () => {
    await start();
    const { summarise } = await import("../src/state/summary");
    expect(summarise("Resources/Locked link.md")).toBe(false);
    await settle();
    expect(h.asked).toEqual([]);
    expect(summarise("Resources/Link.md")).toBe(true);
    await vi.waitFor(() => expect(h.asked).toEqual(["claude"]));
  });
});

describe("a locked note and Google's voices", () => {
  const LONG = `First words. ${"And some more of them. ".repeat(30)}\n\nThe second paragraph.\n`;
  async function listening() {
    h.local.set("knowledgePath.google", JSON.stringify({ on: true, voice: {} }));
    h.local.set("knowledgePath.googleKey", "AIza-test");
    const cloud = await import("../src/lib/cloudTts");
    cloud.setGoogleKey("AIza-test"); cloud.setGooglePrefs({ on: true });
    cloud.setFetchForTests((async (url: string, init?: RequestInit) => {
      if (init?.body) h.google.push((JSON.parse(init.body as string) as { input: { text: string } }).input.text);
      return new Response(JSON.stringify(url.includes("/voices") ? { voices: [{ name: "en-US-Chirp3-HD-Leda", languageCodes: ["en-US"] }] } : { audioContent: "" }), { status: 200 });
    }) as typeof fetch);
    return import("../src/lib/listen");
  }
  it("it's read with the device's own voice", async () => {
    const { startListen, stopListen } = await listening();
    startListen({ key: "Notes/Locked 0a1b2c3d.md", title: "", href: "", body: LONG, onDevice: true });
    await vi.waitFor(() => expect(h.spoken.map((s) => s.text).join(" ")).toContain("The second paragraph."));
    expect(h.google).toEqual([]);
    stopListen();
    startListen({ key: "Notes/Open.md", title: "", href: "", body: LONG });
    await vi.waitFor(() => expect(h.google.length).toBeGreaterThan(0)); // (an open one goes to Google when that's on)
    stopListen();
  });
  it("and never one of Chrome's that speak over the network", async () => {
    h.voices = [{ name: "Google US English", voiceURI: "g", lang: "en-US", localService: false }, { name: "Albert", voiceURI: "a", lang: "en-US", localService: true }, { name: "Samantha", voiceURI: "s", lang: "en-US", localService: true, default: true }];
    const { setListenPrefs, startListen } = await listening();
    setListenPrefs({ voice: { en: "g" } });
    startListen({ key: "Notes/Locked 0a1b2c3d.md", title: "", href: "", body: "One line.\n", onDevice: true });
    await vi.waitFor(() => expect(h.spoken).toEqual([{ text: "One line.", voice: "Samantha" }]));
    setListenPrefs({ voice: { en: "a" } });
    startListen({ key: "Notes/Locked 0a1b2c3d.md", title: "", href: "", body: "One line.\n", onDevice: true });
    await vi.waitFor(() => expect(h.spoken.at(-1)).toEqual({ text: "One line.", voice: "Albert" }));
  });
  it("locking a note stops its reading and forgets the clips made of it, and locking the device forgets all", async () => {
    const s = await start();
    const { getListen, startListen } = await listening();
    s.writeFile("Notes/Open.md", LONG);
    for (const t of [LONG.split("\n")[0].trim(), "The second paragraph.", "Another page's words."]) h.clips.set(`en-US-Chirp3-HD-Leda|${t}`, { k: "" });
    startListen({ key: "Notes/Open.md", title: "", href: "", body: LONG });
    const { lockDevice, setPrivate } = await import("../src/state/privacy");
    const { savePassphrase } = await import("../src/lib/passphrase");
    await savePassphrase("a long passphrase");
    await setPrivate("Notes/Open.md", true, { quiet: true });
    expect(getListen()).toBeNull();
    await vi.waitFor(() => expect([...h.clips.keys()]).toEqual(["en-US-Chirp3-HD-Leda|Another page's words."]));
    await lockDevice();
    await vi.waitFor(() => expect(h.clips.size).toBe(0));
  });
});
