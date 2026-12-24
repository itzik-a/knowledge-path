/* The service worker is registered whenever the app starts: before the page's "load" event, or (as it mostly does) after.
   On a first launch, what the page loaded before the service worker took over goes through it once. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { openOffline } from "../src/lib/offline.ts";

function page(readyState: DocumentReadyState, o: { controlled?: boolean; refused?: boolean } = {}) {
  const on: Record<string, (() => void)[]> = {};
  const listen = (k: string, f: unknown) => { (on[k] ??= []).push(f as () => void); };
  const register = vi.fn(async () => { if (o.refused) throw new TypeError("refused"); return {}; });
  const sw = { controller: o.controlled ? {} : null as object | null, register, addEventListener: listen };
  const fetched: string[] = [], loaded: string[] = [];
  let tell: ((names: string[]) => void) | undefined;
  class Observer {
    constructor(f: (l: { getEntries(): { name: string }[] }) => void) { tell = (names) => f({ getEntries: () => names.map((name) => ({ name })) }); }
    observe() { tell!(loaded); }
  }
  openOffline({
    document: { readyState, baseURI: "https://hub.test/" }, navigator: { serviceWorker: sw }, addEventListener: listen,
    fetch: async (u: string) => { fetched.push(u); return new Response(""); }, PerformanceObserver: Observer,
  } as unknown as Parameters<typeof openOffline>[0]);
  const fire = (k: string) => (on[k] ?? []).splice(0).forEach((f) => f());
  return {
    register, fetched, load: () => fire("load"),
    loads: (...names: string[]) => { loaded.push(...names); tell?.(names); },
    takeOver: () => { sw.controller = {}; fire("controllerchange"); },
  };
}

describe("opening offline", () => {
  it("registers at once when the page has already loaded", () => {
    const p = page("complete");
    expect(p.register).toHaveBeenCalledWith("./sw.js");
    p.load();
    expect(p.register).toHaveBeenCalledTimes(1);
  });
  it("waits for a page that's still loading", () => {
    const p = page("interactive");
    expect(p.register).not.toHaveBeenCalled();
    p.load();
    expect(p.register).toHaveBeenCalledTimes(1);
  });
  it("does nothing in a browser without service workers, or when it's refused", async () => {
    expect(() => openOffline({ navigator: {} } as unknown as Parameters<typeof openOffline>[0])).not.toThrow();
    expect(page("complete", { refused: true }).register).toHaveBeenCalledTimes(1);
    await Promise.resolve();
  });
  it("on a first launch, asks once more for the app's files loaded before it took over", () => {
    const p = page("complete");
    p.loads("https://hub.test/assets/HomeCard-1.js", "https://hub.test/icon.svg", "https://other.test/assets/x.js");
    expect(p.fetched).toEqual([]);
    p.takeOver();
    expect(p.fetched).toEqual(["https://hub.test/assets/HomeCard-1.js"]);
    // one that was on its way, and what asking again reports
    p.loads("https://hub.test/assets/Finance-1.js", "https://hub.test/assets/HomeCard-1.js");
    p.loads("https://hub.test/assets/Finance-1.js");
    expect(p.fetched).toEqual(["https://hub.test/assets/HomeCard-1.js", "https://hub.test/assets/Finance-1.js"]);
  });
  it("asks for nothing again on later launches", () => {
    const p = page("complete", { controlled: true });
    p.loads("https://hub.test/assets/HomeCard-1.js");
    p.takeOver();
    expect(p.fetched).toEqual([]);
  });
  it("is what the app's start uses, for the app itself and not the Mac's small windows", () => {
    const boot = readFileSync(new URL("../src/boot.tsx", import.meta.url), "utf8");
    expect(boot.slice(boot.indexOf("function startApp()"))).toContain("if (import.meta.env.PROD) openOffline();");
  });
});
