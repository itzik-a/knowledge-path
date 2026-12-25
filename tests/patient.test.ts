/* Requests to the sync service on a dead connection (src/lib/patient.ts): given up after 30 seconds of silence, while a
   slow one that keeps coming, or a big push on a poor connection, is left to finish. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { patientFetch, QUIET_MS } from "../src/lib/patient";

type Send = { answer: (r: Response) => void; signal: AbortSignal };
let sent: Send[];
beforeEach(() => {
  sent = [];
  vi.useFakeTimers();
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => new Promise<Response>((answer, no) => {
    sent.push({ answer, signal: init.signal! });
    init.signal!.addEventListener("abort", () => no(init.signal!.reason));
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

/** How it ended, once it has. */
const outcome = (p: Promise<{ bytes: Uint8Array }>) => {
  const o = { now: "waiting" };
  p.then((r) => { o.now = new TextDecoder().decode(r.bytes); }, () => { o.now = "gave up"; });
  return o;
};

describe("a request to the sync service", () => {
  it("gives the whole answer, and leaves no timer behind", async () => {
    const o = outcome(patientFetch("https://hub.test/x"));
    sent[0].answer(new Response("שלום"));
    await vi.advanceTimersByTimeAsync(0);
    expect(o.now).toBe("שלום");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("gives up when no answer comes", async () => {
    const o = outcome(patientFetch("https://hub.test/x"));
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1);
    expect(o.now).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1);
    expect(o.now).toBe("gave up");
  });
  it("gives a big push the time a poor connection needs", async () => {
    const o = outcome(patientFetch("https://hub.test/v/push", { method: "POST", body: "x".repeat(6_000_000) }));
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(o.now).toBe("waiting");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(o.now).toBe("gave up");
  });
  it("waits for a slow answer that keeps coming, and gives up on one that stops halfway", async () => {
    let more!: ReadableStreamDefaultController<Uint8Array>;
    const o = outcome(patientFetch("https://hub.test/f/1"));
    const body = new ReadableStream<Uint8Array>({ start(c) { more = c; sent[0].signal.addEventListener("abort", () => c.error(new Error("aborted"))); } });
    sent[0].answer(new Response(body));
    for (let i = 0; i < 5; i++) { await vi.advanceTimersByTimeAsync(QUIET_MS - 1000); more.enqueue(new TextEncoder().encode("a")); }
    await vi.advanceTimersByTimeAsync(QUIET_MS - 1000);
    expect(o.now).toBe("waiting");
    await vi.advanceTimersByTimeAsync(1000);
    expect(o.now).toBe("gave up");
  });
});
