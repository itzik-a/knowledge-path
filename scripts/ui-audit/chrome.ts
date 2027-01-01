/* A small Chrome DevTools Protocol driver over --remote-debugging-pipe (no port: this Mac's sandbox can't listen on
   one). One Chrome per device profile, one page each; touch and mouse input, viewport, safe areas, screenshots,
   console errors. */
import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync } from "node:fs";
import { mockFor, preflightOk } from "./mocks.ts";

const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export interface Device {
  id: string;
  label: string;
  width: number;
  height: number;
  dpr: number;
  touch: boolean;
  /** the iPhone's status bar and home indicator, the iPad's */
  safe: { top: number; bottom: number; left: number; right: number };
}

type Msg = { id?: number; method?: string; params?: Record<string, unknown>; result?: Record<string, unknown>; error?: { message: string }; sessionId?: string };

/** `--site`: answers for the app's own address (run.ts), with the site's headers. */
let siteFile: ((url: string) => { status: number; headers: { name: string; value: string }[]; body: Buffer } | null) | undefined;
export const serveSite = (f: typeof siteFile) => { siteFile = f; };

/** `--site`: Chrome asks for the service worker's file outside the page, where the audit can't answer, so registering it
    always fails with these words. One the Content-Security-Policy blocks says so in others, and shows. */
const NO_SITE_FOR_WORKER = "An unknown error occurred when fetching the script.";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Page {
  private proc: ChildProcess;
  private nextId = 0;
  private wait = new Map<number, (m: Msg) => void>();
  private session = "";
  errors: string[] = [];
  safeOk = false;
  private closed = false;
  /** a finger left down by `drag`: lifted before the next page */
  private held = false;

  readonly device: Device;

  private constructor(proc: ChildProcess, device: Device) {
    this.proc = proc;
    this.device = device;
    // a request answered as the page closes: its Chrome is gone, which mustn't end the other devices' runs
    (proc.stdio[3] as NodeJS.WritableStream).on("error", (e) => { if (!this.closed) throw e; });
    let buf = "";
    (proc.stdio[4] as NodeJS.ReadableStream).on("data", (d: Buffer) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf("\0")) >= 0) {
        const m = JSON.parse(buf.slice(0, i)) as Msg;
        buf = buf.slice(i + 1);
        if (m.id != null) { this.wait.get(m.id)?.(m); this.wait.delete(m.id); }
        else this.event(m);
      }
    });
  }

  private event(m: Msg) {
    if (m.method === "Runtime.exceptionThrown") {
      const d = (m.params as { exceptionDetails: { text: string; exception?: { description?: string } } }).exceptionDetails;
      this.errors.push((d.exception?.description ?? d.text).split("\n")[0]);
    } else if (m.method === "Runtime.consoleAPICalled") {
      const p = m.params as { type: string; args: { value?: unknown; description?: string }[] };
      if (p.type === "error") this.errors.push(p.args.map((a) => String(a.value ?? a.description ?? "")).join(" ").slice(0, 300));
    } else if (m.method === "Fetch.requestPaused") {
      // nothing leaves this Mac: every web request fails as if offline (the app runs from file://), except the
      // made-up answers in mocks.ts
      const { requestId: id, request } = m.params as { requestId: string; request: { url: string; method?: string; postData?: string } };
      const own = siteFile?.(request.url);
      if (own) {
        void this.send("Fetch.fulfillRequest", { requestId: id, responseCode: own.status, body: own.body.toString("base64"), responseHeaders: own.headers }).catch(() => {});
        return;
      }
      // a CORS preflight for a mocked POST is answered by its headers alone
      const body = process.env.AUDIT_MAPS === "live" && request.url.startsWith("https://tiles.openfreemap.org/") ? null
        : request.method === "OPTIONS" && preflightOk(request.url) ? "" : mockFor(request.url, request.postData);
      // AUDIT_MAPS=live: OpenFreeMap's real style and tiles, to look at the trip map by eye
      if (body === null) void this.send("Fetch.continueRequest", { requestId: id }).catch(() => {});
      else if (body != null) {
        void this.send("Fetch.fulfillRequest", {
          requestId: id, responseCode: 200, body: Buffer.from(body).toString("base64"),
          responseHeaders: [{ name: "Content-Type", value: "application/json" }, { name: "Access-Control-Allow-Origin", value: "*" },
            { name: "Access-Control-Allow-Headers", value: "Authorization, *" }, { name: "Access-Control-Allow-Methods", value: "GET, PUT, POST, DELETE, OPTIONS" }],
        }).catch(() => {});
      } else void this.send("Fetch.failRequest", { requestId: id, errorReason: "InternetDisconnected" }).catch(() => {});
    } else if (m.method === "Log.entryAdded") {
      const e = (m.params as { entry: { level: string; text: string; url?: string } }).entry;
      // offline fetches to other sites are expected here (no network for the app's images and APIs)
      if (e.level === "error" && !/net::ERR_|Failed to load resource/.test(e.text) && !(siteFile && e.text === NO_SITE_FOR_WORKER)) this.errors.push(e.text.slice(0, 300));
    }
  }

  static async open(device: Device, profileDir: string): Promise<Page> {
    const proc = spawn(CHROME, ["--headless=new", "--remote-debugging-pipe", "--allow-file-access-from-files", "--hide-scrollbars",
      "--disable-gpu", "--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--no-first-run", "--no-default-browser-check", "--disable-extensions", "--mute-audio",
      `--user-data-dir=${profileDir}`, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
    const p = new Page(proc, device);
    const t = await p.send("Target.createTarget", { url: "about:blank" }, false);
    const a = await p.send("Target.attachToTarget", { targetId: t.targetId, flatten: true }, false);
    p.session = a.sessionId as string;
    await p.send("Runtime.enable");
    await p.send("Log.enable");
    await p.send("Page.enable");
    await p.send("Fetch.enable", { patterns: [{ urlPattern: "http://*" }, { urlPattern: "https://*" }] });
    await p.setViewport(device.height);
    if (device.touch) {
      const ipad = device.width >= 768;
      await p.send("Emulation.setUserAgentOverride", {
        userAgent: ipad
          ? "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
          : "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
        platform: ipad ? "MacIntel" : "iPhone",
      });
      await p.send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await p.send("Emulation.setEmulatedMedia", { features: [{ name: "pointer", value: "coarse" }, { name: "hover", value: "none" }, { name: "any-pointer", value: "coarse" }] });
    } else {
      await p.send("Emulation.setEmulatedMedia", { features: [{ name: "pointer", value: "fine" }, { name: "hover", value: "hover" }] });
    }
    // env(safe-area-inset-*) as on the device (newer Chrome only; without it the check says so)
    try {
      const s = device.safe;
      await p.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: s.top, topMax: s.top, bottom: s.bottom, bottomMax: s.bottom, left: s.left, leftMax: s.left, right: s.right, rightMax: s.right } });
      p.safeOk = true;
    } catch { p.safeOk = false; }
    return p;
  }

  send(method: string, params: Record<string, unknown> = {}, inSession = true): Promise<Record<string, unknown>> {
    if (this.closed) return Promise.reject(new Error(`${method}: the page is closed`));
    const id = ++this.nextId;
    return new Promise((res, rej) => {
      const timer = setTimeout(() => { this.wait.delete(id); rej(new Error(`${method} timed out`)); }, 60_000);
      this.wait.set(id, (m) => { clearTimeout(timer); if (m.error) rej(new Error(`${method}: ${m.error.message}`)); else res(m.result ?? {}); });
      (this.proc.stdio[3] as NodeJS.WritableStream).write(JSON.stringify({ id, method, params, ...(inSession ? { sessionId: this.session } : {}) }) + "\0");
    });
  }

  async setViewport(height: number, width = this.device.width) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: this.device.dpr, mobile: this.device.touch });
  }

  /** Run an expression in the page (awaited); its value back. */
  async eval<T = unknown>(expr: string): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    const ex = r.exceptionDetails as { exception?: { description?: string }; text: string } | undefined;
    if (ex) throw new Error(`in page: ${(ex.exception?.description ?? ex.text).split("\n")[0]}`);
    return (r.result as { value: T }).value;
  }

  async waitFor(expr: string, ms = 10_000): Promise<boolean> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (await this.eval<boolean>(`!!(${expr})`)) return true; } catch { /* page loading */ }
      await sleep(100);
    }
    return false;
  }

  async goto(url: string) {
    if (this.held) { await this.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] }); this.held = false; }
    await this.send("Page.navigate", { url: "about:blank" });
    await sleep(50);
    await this.send("Page.navigate", { url });
    await this.waitFor("window.__audit && window.__audit.ready()", 20_000);
  }

  /** The middle of the first visible element that matches, or null. */
  async center(selector: string): Promise<[number, number] | null> {
    return this.eval<[number, number] | null>(`(() => {
      const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      if (!el) return null;
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
  }

  /** a mouse over (x, y), for :hover (fine pointers only) */
  async hoverAt(x: number, y: number) {
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
  }

  async tapAt(x: number, y: number) {
    if (this.device.touch) {
      await this.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await sleep(50);
      await this.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
      await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
      await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    }
  }

  /** Tap (touch) or click (mouse) an element; false when there's none. */
  async tap(selector: string): Promise<boolean> {
    const c = await this.center(selector);
    if (!c) return false;
    await this.tapAt(c[0], c[1]);
    return true;
  }

  /** Tap the first visible button, link or tab whose text (or label) is `text`; false when there's none. */
  async tapText(text: string, within = "body"): Promise<boolean> {
    const c = await this.eval<[number, number] | null>(`(() => {
      const want = ${JSON.stringify(text)}.toLowerCase();
      const root = document.querySelector(${JSON.stringify(within)}) || document.body;
      const els = [...root.querySelectorAll("button, a, [role=button], [role=tab], label, summary")];
      const name = (e) => (e.getAttribute("aria-label") || e.textContent || "").trim().replace(/\\s+/g, " ").toLowerCase();
      const el = els.find((e) => name(e) === want && e.getBoundingClientRect().width > 0) || els.find((e) => name(e).startsWith(want) && e.getBoundingClientRect().width > 0);
      if (!el) return null;
      el.scrollIntoView({ block: "nearest" });
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    })()`);
    if (!c) return false;
    await this.tapAt(c[0], c[1]);
    return true;
  }

  /** A finger or the mouse along a path. `hold`: it stays down at the end (a finger only). */
  async drag(points: [number, number][], hold = false) {
    const [x0, y0] = points[0];
    if (this.device.touch) {
      await this.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y: y0 }] });
      for (const [x, y] of points.slice(1)) { await this.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] }); await sleep(16); }
      this.held = hold;
      if (!hold) await this.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } else {
      await this.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x0, y: y0, button: "left", clickCount: 1 });
      for (const [x, y] of points.slice(1)) { await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 }); await sleep(16); }
      const [xe, ye] = points[points.length - 1];
      await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: xe, y: ye, button: "left", clickCount: 1 });
    }
  }

  /** A trackpad's two fingers over (x, y): scroll events of (dx, dy) each, as the page gets them. */
  async wheel(x: number, y: number, moves: [number, number][]) {
    await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    for (const [deltaX, deltaY] of moves) { await this.send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX, deltaY }); await sleep(16); }
  }

  /** A key: "Escape", "Enter", "k" with modifiers (4 = ⌘ / Meta, 8 = Shift, 2 = Ctrl, 1 = Alt). */
  async key(key: string, modifiers = 0) {
    const code = key.length === 1 ? `Key${key.toUpperCase()}` : key;
    const vk: Record<string, number> = { Escape: 27, Enter: 13, Tab: 9, ArrowDown: 40, ArrowUp: 38, ArrowLeft: 37, ArrowRight: 39, Backspace: 8 };
    const windowsVirtualKeyCode = vk[key] ?? key.toUpperCase().charCodeAt(0);
    const text = key.length === 1 && !(modifiers & 6) ? key : undefined;
    await this.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, modifiers, windowsVirtualKeyCode, text });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode });
  }

  async type(text: string) {
    await this.send("Input.insertText", { text });
  }

  async screenshot(file: string, full = false) {
    const r = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full });
    writeFileSync(file, Buffer.from(r.data as string, "base64"));
  }

  close() { this.closed = true; this.proc.kill(); }
}
