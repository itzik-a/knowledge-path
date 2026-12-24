/* The UI audit: `npm run audit` (run it outside the sandbox: Chrome needs to). Builds the app with the audit hook,
   opens it in headless Chrome as an iPhone, an iPad (both ways) and a Mac, light and dark (Sepia, Graphite and
   Crimson on a short list), loads a made-up vault (fixture.ts; none of my data), visits every screen and flow in
   screens.ts, screenshots each and runs the checks in checks.ts on it. Writes .ui-audit/runs/<time>/ (shots,
   results.json, report.html, contact sheets) and points .ui-audit/latest at it; the report marks screenshots that
   changed since the run before.

   Only the newest KEEP_RUNS runs are kept (each is some 10 to 60 MB); a run with a review.json stays.

   Options: --only=iphone-light,mac (variant ids or prefixes) · --screens=home,note-long · --jobs=4 · --no-build ·
   --site (the app at an https address with the headers in public/_headers, so what the Content-Security-Policy
   blocks shows as an error; its runs are kept apart, in .ui-audit/site) */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Page, serveSite, sleep, type Device } from "./chrome.ts";
import { CHECKS_JS, type Finding } from "./checks.ts";
import { SCREENS, type Ctx, type DeviceKind, type Screen } from "./screens.ts";
import { writeReport, writeContactSheets } from "./report.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SITE = process.argv.includes("--site");
const OUT = join(ROOT, ".ui-audit", ...(SITE ? ["site"] : []));
const APP = join(ROOT, ".ui-audit", "app");
const SITE_URL = "https://hub.audit/";
const KEEP_RUNS = 10;
/** A device's screens are split into parts of at most this many, each in its own Chrome (every screen starts fresh). */
const PART = 45;
const PASS = "audit passphrase";
/** The vault on the sync service, which `mocks.ts` answers for (its key doesn't open, so a sync ends in an error). */
const SIGNED_IN = { url: "https://hub-sync.knowledge-hub-worker-ia.workers.dev", session: "audit", id: "s1", name: "Mac", active: true };

/** Old runs go once a new one is written: all but the newest KEEP_RUNS, and never one with a review (README.md). */
function pruneRuns() {
  const dir = join(OUT, "runs");
  const runs = readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d$/.test(n)).sort();
  for (const n of runs.slice(0, -KEEP_RUNS)) if (!existsSync(join(dir, n, "review.json"))) rmSync(join(dir, n), { recursive: true, force: true });
}

/* The Home Screen app as iOS lays it out: the status bar style is "default" (index.html), so the web view starts
   below the status bar (no top inset, a shorter view) and runs down to the home indicator (a bottom inset). */
const IPHONE: Device = { id: "iphone", label: "iPhone 16 (393×793 below the status bar)", width: 393, height: 793, dpr: 2, touch: true, safe: { top: 0, bottom: 34, left: 0, right: 0 } };
const IPAD: Device = { id: "ipad", label: "iPad Air portrait (820×1156)", width: 820, height: 1156, dpr: 1, touch: true, safe: { top: 0, bottom: 20, left: 0, right: 0 } };
const IPAD_L: Device = { id: "ipad-land", label: "iPad Air landscape (1180×796)", width: 1180, height: 796, dpr: 1, touch: true, safe: { top: 0, bottom: 20, left: 0, right: 0 } };
const MAC: Device = { id: "mac", label: "Mac (1440×900)", width: 1440, height: 900, dpr: 1, touch: false, safe: { top: 0, bottom: 0, left: 0, right: 0 } };

export interface Variant { id: string; device: Device; kind: DeviceKind; theme: "light" | "dark" | "sepia"; accent?: string; core?: boolean }

const VARIANTS: Variant[] = [
  { id: "iphone-light", device: IPHONE, kind: "phone", theme: "light" },
  { id: "iphone-dark", device: IPHONE, kind: "phone", theme: "dark" },
  { id: "ipad-light", device: IPAD, kind: "tablet", theme: "light" },
  { id: "ipad-dark", device: IPAD, kind: "tablet", theme: "dark" },
  { id: "ipad-land-light", device: IPAD_L, kind: "tablet", theme: "light" },
  { id: "mac-light", device: MAC, kind: "mac", theme: "light" },
  { id: "mac-dark", device: MAC, kind: "mac", theme: "dark" },
  { id: "iphone-sepia", device: IPHONE, kind: "phone", theme: "sepia", core: true },
  { id: "iphone-graphite", device: IPHONE, kind: "phone", theme: "light", accent: "graphite", core: true },
  { id: "iphone-crimson-dark", device: IPHONE, kind: "phone", theme: "dark", accent: "crimson", core: true },
  { id: "mac-sepia", device: MAC, kind: "mac", theme: "sepia", core: true },
  { id: "mac-graphite", device: MAC, kind: "mac", theme: "light", accent: "graphite", core: true },
  { id: "mac-graphite-dark", device: MAC, kind: "mac", theme: "dark", accent: "graphite", core: true },
];

export interface Shot { screen: string; name: string; file: string; vw?: number; vh?: number; bottomFile?: string; findings: Finding[]; errors: string[]; ms: number; changed?: boolean; bottomChanged?: boolean; failed?: string }
export interface VariantResult { variant: string; label: string; theme: string; accent?: string; width: number; height: number; safeOk: boolean; shots: Shot[] }

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const list = (v?: string) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined);

function localDay(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The built app as Cloudflare Pages serves it: the headers of the `/*` block, and the page for a file that isn't there. */
function site() {
  const headers = (/^\/\*\n((?:[ \t]+.*\n)+)/m.exec(readFileSync(join(APP, "_headers"), "utf8"))?.[1] ?? "").trim().split("\n")
    .map((l) => ({ name: l.slice(0, l.indexOf(":")).trim(), value: l.slice(l.indexOf(":") + 1).trim() }));
  const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
  return (url: string) => {
    if (!url.startsWith(SITE_URL)) return null;
    const path = resolve(APP, decodeURIComponent(new URL(url).pathname).slice(1) || "index.html");
    const file = path.startsWith(APP + "/") && existsSync(path) ? path : join(APP, "index.html");
    return { status: 200, headers: [...headers, { name: "Content-Type", value: TYPES[extname(file)] ?? "application/octet-stream" }], body: readFileSync(file) };
  };
}

const hashOf = (file: string) => (existsSync(file) ? createHash("sha1").update(readFileSync(file)).digest("hex") : "");

async function settle(p: Page) {
  await sleep(250);
  await p.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`).catch(() => {});
  await p.eval(`window.__audit && __audit.hideToast()`).catch(() => {});
  await sleep(250);
}

async function runVariant(v: Variant, part: number, screens: Screen[], runDir: string, prevDir: string | undefined): Promise<VariantResult> {
  const shotsDir = join(runDir, "shots", v.id);
  mkdirSync(shotsDir, { recursive: true });
  const profile = join(OUT, "profiles", `${v.id}-${part}`);
  rmSync(profile, { recursive: true, force: true });
  mkdirSync(profile, { recursive: true });
  const p = await Page.open(v.device, profile);
  const base = SITE ? SITE_URL : `file://${APP}/index.html`;
  const today = localDay();
  const result: VariantResult = { variant: v.id, label: v.device.label, theme: v.theme, accent: v.accent, width: v.device.width, height: v.device.height, safeOk: p.safeOk, shots: [] };
  try {
    // first visit: this device's settings, the test vault, Training and Finance; then every screen from a fresh load
    await p.send("Page.navigate", { url: `${base}#home` });
    if (!(await p.waitFor("window.__audit", 30_000))) throw new Error("the app didn't start (no window.__audit)");
    await p.eval(`(() => {
      localStorage.setItem("knowledgePath.introDone", "true");
      localStorage.setItem("knowledgePath.theme", ${JSON.stringify(v.theme)});
      localStorage.setItem("knowledgePath.passphrase", ${JSON.stringify(PASS)});
      ${v.accent ? `localStorage.setItem("knowledgePath.accent", ${JSON.stringify(v.accent)});` : ""}
    })()`);
    await p.eval(`__audit.seed()`);
    await p.eval(`__audit.accent(${JSON.stringify(v.accent ?? null)} || undefined)`);
    await p.eval(`__audit.training()`);
    await p.eval(`__audit.finance()`);
    await sleep(1500); // the store writes to IndexedDB in batches
    await p.goto(`${base}#home`);
    await sleep(800);
    const train = await p.eval<{ workout?: string; routine?: string }>(`__audit.trainIds()`);
    // this device's settings as seeded: every screen starts from them (a step that narrows the sidebar, folds a
    // card or starts cooking changes them for the screens after it otherwise)
    const stored = await p.eval<string>(`JSON.stringify(Object.fromEntries(Object.entries(localStorage)))`);

    for (const s of screens) {
      const t0 = Date.now();
      const shot: Shot = { screen: s.id, name: s.name, file: `shots/${v.id}/${s.id}.png`, findings: [], errors: [], ms: 0 };
      const ctx: Ctx = { p, today, train, fail: (message) => shot.findings.push({ check: "flow", severity: "high", message, where: s.name }) };
      try {
        await p.setViewport(v.device.height);
        if (await p.eval<boolean>(`window.__audit ? __audit.fresh(${JSON.stringify(PASS)}) : false`)) await sleep(1500); // the store writes in batches
        await p.eval(`(() => { const s = ${JSON.stringify(stored)}; localStorage.clear(); for (const [k, v] of Object.entries(JSON.parse(s))) localStorage.setItem(k, v); })()`).catch(() => {});
        p.errors = [];
        const hash = typeof s.hash === "function" ? s.hash(ctx) : s.hash;
        await p.goto(`${base}${hash}`);
        await p.eval(`document.fonts.ready`);
        await settle(p);
        if (s.hub) { // sign in, draw the page again, and sync as on coming back to the app
          await p.eval(`(async () => { await __audit.hub(${JSON.stringify(SIGNED_IN)}); location.hash = "#more"; await new Promise((r) => setTimeout(r, 150)); location.hash = ${JSON.stringify(hash)}; document.dispatchEvent(new Event("visibilitychange")); })()`);
          await sleep(900);
        }
        if (s.finance) { await p.eval(`__audit.finance()`); await sleep(900); }
        if (s.steps) await s.steps(ctx);
        await settle(p);
        await p.eval(CHECKS_JS);
        const kb = await p.eval<boolean>(`innerHeight < ${v.device.height - 100}`);
        const opts = { touch: v.device.touch, safeTop: v.device.safe.top, safeBottom: v.device.safe.bottom, kb, contrast: v.accent !== "graphite" };
        shot.findings.push(...(await p.eval<Finding[]>(`__checks(${JSON.stringify(opts)})`)));
        [shot.vw, shot.vh] = await p.eval<[number, number]>(`[innerWidth, innerHeight]`);
        await p.screenshot(join(runDir, shot.file));
        if (s.bottom) {
          const scrolls = await p.eval<boolean>(`document.scrollingElement.scrollHeight > innerHeight + 40`);
          if (scrolls) {
            await p.eval(`scrollTo(0, document.scrollingElement.scrollHeight)`);
            await sleep(500);
            const more = await p.eval<Finding[]>(`__checks(${JSON.stringify({ ...opts, bottom: true })})`);
            const seen = new Set(shot.findings.map((f) => f.check + f.message));
            shot.findings.push(...more.filter((f) => !seen.has(f.check + f.message)).map((f) => ({ ...f, end: true })));
            shot.bottomFile = `shots/${v.id}/${s.id}-end.png`;
            await p.screenshot(join(runDir, shot.bottomFile));
          }
        }
        shot.errors = [...new Set(p.errors)];
      } catch (e) {
        shot.failed = (e as Error).message;
        try { await p.screenshot(join(runDir, shot.file)); } catch { /* the page is gone */ }
      }
      if (prevDir) {
        shot.changed = hashOf(join(prevDir, shot.file)) !== hashOf(join(runDir, shot.file));
        if (shot.bottomFile) shot.bottomChanged = hashOf(join(prevDir, shot.bottomFile)) !== hashOf(join(runDir, shot.bottomFile));
      }
      shot.ms = Date.now() - t0;
      result.shots.push(shot);
      process.stdout.write(`  ${v.id.padEnd(20)} ${s.id.padEnd(22)} ${shot.failed ? "FAILED " + shot.failed : `${shot.findings.length} findings`}\n`);
    }
  } finally {
    p.close();
  }
  return result;
}

async function main() {
  if (!process.argv.includes("--no-build")) {
    console.log("Building the app with the audit hook…");
    const b = spawnSync("npx", ["vite", "build", "--config", "scripts/ui-audit/vite.audit.ts"], { cwd: ROOT, stdio: "inherit" });
    if (b.status !== 0) process.exit(b.status ?? 1);
  }
  if (SITE) serveSite(site());
  const only = list(arg("only"));
  const pick = list(arg("screens"));
  const jobs = Number(arg("jobs") ?? 4);
  const variants = VARIANTS.filter((v) => !only || only.some((o) => v.id === o || v.id.startsWith(o)));
  const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
  const runDir = join(OUT, "runs", stamp);
  mkdirSync(runDir, { recursive: true });
  const latest = join(OUT, "latest");
  let prevDir: string | undefined;
  try { prevDir = resolve(OUT, readlinkSync(latest)); } catch { /* the first run */ }

  const queue = variants.flatMap((v) => {
    const screens = SCREENS.filter((s) => (!s.on || s.on.includes(v.kind)) && (!v.core || s.core) && (!pick || pick.includes(s.id)));
    return Array.from({ length: Math.ceil(screens.length / PART) }, (_, part) => ({ v, part, screens: screens.slice(part * PART, (part + 1) * PART) }));
  });
  const total = queue.reduce((n, q) => n + q.screens.length, 0);
  console.log(`${variants.length} variants, ${total} screens in ${queue.length} parts → ${runDir}`);
  const results: VariantResult[] = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    for (let q = queue.shift(); q; q = queue.shift()) {
      try {
        const r = await runVariant(q.v, q.part, q.screens, runDir, prevDir);
        const have = results.find((x) => x.variant === r.variant);
        if (have) have.shots.push(...r.shots); else results.push(r);
      }
      catch (e) { console.error(`${q.v.id}: ${(e as Error).message}`); }
    }
  }));
  const order = new Map(SCREENS.map((s, i) => [s.id, i]));
  for (const r of results) r.shots.sort((a, b) => order.get(a.screen)! - order.get(b.screen)!);
  results.sort((a, b) => VARIANTS.findIndex((v) => v.id === a.variant) - VARIANTS.findIndex((v) => v.id === b.variant));
  const run = { at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), prev: prevDir, results };
  writeFileSync(join(runDir, "results.json"), JSON.stringify(run, null, 1));
  rmSync(latest, { force: true });
  symlinkSync(join("runs", stamp), latest);
  await writeContactSheets(runDir, results);
  writeReport(runDir);
  pruneRuns();
  const n = results.reduce((s, r) => s + r.shots.reduce((t, x) => t + x.findings.length, 0), 0);
  const errors = new Map<string, string[]>();
  for (const r of results) for (const s of r.shots) for (const e of s.errors) errors.set(e, [...(errors.get(e) ?? []), s.screen]);
  if (SITE) for (const [e, on] of errors) console.log(`error on ${on.length} (${[...new Set(on)].slice(0, 4).join(", ")}): ${e}`);
  // the run fails when a screen is missing or didn't open, and with --site when one logged an error
  const shots = results.flatMap((r) => r.shots), failed = shots.filter((s) => s.failed).length;
  if (shots.length < total || failed) { console.log(`${total - shots.length} screens missing, ${failed} failed`); process.exitCode = 1; }
  if (SITE && errors.size) process.exitCode = 1;
  console.log(`\nDone in ${run.seconds}s: ${n} findings.\nReport: ${join(latest, "report.html")}`);
}

await main();
