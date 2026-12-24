/* The service worker (public/sw.js) in a stand-in for the browser's: what opens offline is the app's page, whatever
   else was opened by its own address, with every file the app needs to start, kept from its first launch. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function worker() {
  const store = new Map<string, Response>();
  const on: Record<string, (e: unknown) => void> = {};
  let answer: (url: string) => Response = () => { throw new TypeError("offline"); };
  const cache = {
    match: async (r: string | { url: string }) => store.get(typeof r === "string" ? r : r.url)?.clone(),
    put: async (r: string | { url: string }, res: Response) => void store.set(typeof r === "string" ? r : r.url, res),
    keys: async () => [], delete: async () => true,
  };
  const self = { registration: { scope: "https://hub.test/" }, location: { origin: "https://hub.test" }, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; }, skipWaiting: async () => {} };
  // eslint-disable-next-line no-new-func
  new Function("self", "caches", "fetch", readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"))(self, { open: async () => cache, keys: async () => [] }, async (r: string | { url: string }) => answer(typeof r === "string" ? r : r.url));
  return {
    serve: (f: typeof answer) => { answer = f; },
    kept: () => [...store.keys()].map((u) => u.replace("https://hub.test/", "")).sort(),
    async install() {
      let done!: Promise<void>;
      on.install({ waitUntil: (p: Promise<void>) => { done = p; } });
      await done;
    },
    async navigate(url: string) {
      let res!: Promise<Response>;
      on.fetch({ request: { url, method: "GET", mode: "navigate" }, respondWith: (r: Promise<Response>) => { res = r; }, waitUntil: () => {} });
      return (await res).text();
    },
  };
}
const reply = (body: string, type: string) => new Response(body, { headers: { "content-type": type } });

describe("what opens offline", () => {
  it("is the app, also after a file was opened by its own address", async () => {
    const w = worker();
    w.serve((u) => (u.endsWith(".svg") ? reply("<svg/>", "image/svg+xml") : reply("the app", "text/html; charset=utf-8")));
    expect(await w.navigate("https://hub.test/")).toBe("the app");
    expect(await w.navigate("https://hub.test/icon.svg")).toBe("<svg/>");
    w.serve(() => { throw new TypeError("offline"); });
    expect(await w.navigate("https://hub.test/")).toBe("the app");
  });
  it("is whole after one launch: every file the app starts with, and not the parts loaded on first use", async () => {
    const files: Record<string, string> = {
      "": '<link href="./icon.svg"><link rel="modulepreload" href="./assets/helper-1.js"><script type="module" src="./assets/index-1.js"></script>',
      "icon.svg": "<svg/>",
      "assets/index-1.js": 'import{a}from"./helper-1.js";const d=["./boot-1.js","./store-1.js","./boot-1.css","./Editor-1.js"];import("./boot-1.js")',
      "assets/helper-1.js": "export const a=1",
      "assets/boot-1.js": 'import{b}from"./store-1.js";import"./side.effect-1.js";import{gone}from"./gone-1.js";const e=()=>import("./Editor-1.js")',
      "assets/boot-1.css": "body{}",
      "assets/store-1.js": "import{a}from`./helper-1.js`;import{c}from'./deep-1.js';import'./boot-1.js'",
      "assets/side.effect-1.js": "", "assets/deep-1.js": "export const c=1", "assets/Editor-1.js": "export{}",
    };
    const w = worker();
    // a file that's gone is answered with the site's page, as on Cloudflare
    w.serve((u) => { const f = u.replace("https://hub.test/", ""); return f && f in files ? reply(files[f], f.endsWith(".js") ? "text/javascript" : "text/css") : reply(files[""], "text/html"); });
    await w.install();
    expect(w.kept()).toEqual(["", "assets/boot-1.css", "assets/boot-1.js", "assets/deep-1.js", "assets/helper-1.js", "assets/index-1.js", "assets/side.effect-1.js", "assets/store-1.js", "icon.svg"]);
  });
  it("still installs without a network", async () => {
    const w = worker();
    await w.install();
    expect(w.kept()).toEqual([]);
  });
});
