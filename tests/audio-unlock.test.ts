// The Google voices' <audio> element is unlocked only by a tap that asks for speech: on the iPhone any play, even of
// silence, stops what another app is playing (src/lib/cloudTts.ts, PLAN.md §66).
import { beforeEach, describe, expect, it, vi } from "vitest";

let plays: string[] = [];
let handlers: string[] = [];
let active = true;
class FakeAudio {
  src = ""; playbackRate = 1; preservesPitch = true;
  onended: (() => void) | null = null; onerror = null; onpause = null;
  pause() {}
  play() {
    plays.push(this.src.startsWith("data:") ? "silence" : "clip");
    if (!this.src.startsWith("data:")) setTimeout(() => this.onended?.(), 0);
    return Promise.resolve();
  }
}
let tts: typeof import("../src/lib/cloudTts.ts");

beforeEach(async () => {
  plays = []; handlers = []; active = true;
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("document", { addEventListener: (t: string) => { handlers.push(t); }, removeEventListener: () => {} });
  vi.stubGlobal("navigator", { userActivation: { get isActive() { return active; } } });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
  vi.resetModules();
  tts = await import("../src/lib/cloudTts.ts");
  tts.setFetchForTests((async (url: string) => new Response(JSON.stringify(url.includes("/voices")
    ? { voices: [{ name: "en-US-Chirp3-HD-Leda", languageCodes: ["en-US"], ssmlGender: "FEMALE" }] } : { audioContent: btoa("ID3") }), { status: 200 })) as typeof fetch);
});

describe("unlocking the voices", () => {
  it("does nothing when the app opens, and listens for no tap", () => {
    expect(plays).toEqual([]);
    expect(handlers.filter((t) => ["touchend", "click", "keydown"].includes(t))).toEqual([]);
  });

  it("plays silence at once in the tap that asks for speech, and only the first time", async () => {
    const first = tts.playCloud("Hello", "en-US", 1);
    expect(plays).toEqual(["silence"]);
    await first.catch(() => {});
    const n = plays.filter((p) => p === "silence").length;
    await tts.playCloud("Again", "en-US", 1).catch(() => {});
    expect(plays.filter((p) => p === "silence").length).toBe(n);
  });

  it("waits for a tap", () => {
    active = false;
    tts.unlockCloud();
    expect(plays).toEqual([]);
    active = true;
    tts.unlockCloud();
    expect(plays).toEqual(["silence"]);
  });
});
