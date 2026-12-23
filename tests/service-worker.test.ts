/* The service worker (public/sw.js) in a stand-in for the browser's: what opens offline is the app's page, whatever
   else was opened by its own address. */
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
  const self = { registration: { scope: "https://hub.test/" }, location: { origin: "https://hub.test" }, addEventListener: (k: string, f: (e: unknown) => void) => { on[k] = f; } };
  // eslint-disable-next-line no-new-func
  new Function("self", "caches", "fetch", readFileSync(new URL("../public/sw.js", import.meta.url), "utf8"))(self, { open: async () => cache, keys: async () => [] }, async (r: { url: string }) => answer(r.url));
  return {
    serve: (f: typeof answer) => { answer = f; },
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
});
