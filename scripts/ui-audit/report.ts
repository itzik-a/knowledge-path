/* The UI audit's report: one HTML file in the run's folder (report.html) to open on the Mac. My own review of the
   screenshots, if written (review.json in the run's folder), comes first, then the automatic findings grouped
   across devices, console errors, and every screenshot by screen. Also contact sheets (contact/*.png: a dozen
   screenshots a picture) for reading a run quickly. `node scripts/ui-audit/report.ts` writes the report again
   for .ui-audit/latest (after review.json changes). */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Page, sleep } from "./chrome.ts";
import type { Finding } from "./checks.ts";
import type { Shot, VariantResult } from "./run.ts";

export interface ReviewItem {
  title: string;
  severity: "high" | "medium" | "low";
  /** where and what, in a sentence or two */
  detail: string;
  /** screenshots, as paths in the run's folder */
  shots?: string[];
  /** what a fix would be */
  fix?: string;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const SEV = { high: 0, medium: 1, low: 2 } as const;
const CHECK_NAMES: Record<string, string> = {
  flow: "Didn't work", overflow: "Wider than the screen", clipped: "Text cut off", overlap: "Floating things overlap",
  "hidden-end": "End of the page under a bar", "tap-target": "Small tap target", contrast: "Low contrast",
  "safe-area": "Under the status bar / home indicator", rtl: "Hebrew left to right", "text-overlap": "Text on text",
  image: "Broken image", "no-name": "Button with no name",
};

interface Occ { variant: VariantResult; shot: Shot; f: Finding }

function shotWithBox(o: Occ, cls = "") {
  const img = o.f.end && o.shot.bottomFile ? o.shot.bottomFile : o.shot.file;
  const vw = o.shot.vw ?? o.variant.width, vh = o.shot.vh ?? o.variant.height;
  const b = o.f.box;
  const box = b ? `<span class="box" style="left:${(b[0] / vw) * 100}%;top:${(b[1] / vh) * 100}%;width:${(b[2] / vw) * 100}%;height:${(b[3] / vh) * 100}%"></span>` : "";
  return `<a class="shot ${cls}" href="${esc(img)}" target="_blank"><img loading="lazy" src="${esc(img)}" alt="">${box}</a>`;
}

export function writeReport(runDir: string) {
  const run = JSON.parse(readFileSync(join(runDir, "results.json"), "utf8")) as { at: string; seconds: number; prev?: string; results: VariantResult[] };
  const review: ReviewItem[] = existsSync(join(runDir, "review.json")) ? JSON.parse(readFileSync(join(runDir, "review.json"), "utf8")) : [];
  const occs: Occ[] = run.results.flatMap((variant) => variant.shots.flatMap((shot) => shot.findings.map((f) => ({ variant, shot, f }))));

  // group: the same check at the same place (sizes and counts aside) across devices and screens
  const groups = new Map<string, Occ[]>();
  for (const o of occs) {
    // a small tap target or low contrast is usually one component everywhere: group by the element and its size
    const last = o.f.where.split(" > ").pop() ?? "";
    const strip = (m: string) => m.replace(/“[^”]*”/g, "").replace(/, and \d+ more like it/, "");
    const key = o.f.check === "tap-target" ? `tap|${last}|${(o.f.box?.[2] ?? 0) >= 44 ? "w" : "n"}${(o.f.box?.[3] ?? 0) >= 44 ? "h" : "s"}|${o.f.box?.[3]}`
      : o.f.check === "contrast" ? `contrast|${last}|${o.f.message.match(/[\d.]+:1/)?.[0]}`
      : `${o.f.check}|${o.f.where}|${strip(o.f.message).replace(/[\d.]+/g, "#")}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(o);
  }
  const sorted = [...groups.values()].sort((a, b) => SEV[a[0].f.severity] - SEV[b[0].f.severity] || b.length - a.length);
  const counts = { high: 0, medium: 0, low: 0 };
  for (const g of sorted) counts[g[0].f.severity]++;
  const byCheck = new Map<string, number>();
  for (const g of sorted) byCheck.set(g[0].f.check, (byCheck.get(g[0].f.check) ?? 0) + 1);

  const errors = new Map<string, string[]>();
  for (const v of run.results) for (const s of v.shots) {
    for (const e of s.errors) (errors.get(e) ?? errors.set(e, []).get(e)!).push(`${v.variant} · ${s.screen}`);
    if (s.failed) (errors.get(`The audit couldn't run this screen: ${s.failed}`) ?? errors.set(`The audit couldn't run this screen: ${s.failed}`, []).get(`The audit couldn't run this screen: ${s.failed}`)!).push(`${v.variant} · ${s.screen}`);
  }
  const changed = run.results.reduce((n, v) => n + v.shots.filter((s) => s.changed || s.bottomChanged).length, 0);
  const screens = [...new Set(run.results.flatMap((v) => v.shots.map((s) => s.screen)))];

  const reviewHtml = review.length ? `<section><h2>My review <small>${review.length}</small></h2>
    <p class="muted">What I saw looking through the screenshots, most serious first. Tell me which to fix.</p>
    <ol class="review">${[...review].sort((a, b) => SEV[a.severity] - SEV[b.severity]).map((r, i) => `<li id="r${i + 1}">
      <div class="rh"><span class="sev ${r.severity}">${r.severity}</span><b>${esc(r.title)}</b></div>
      <p>${esc(r.detail)}</p>${r.fix ? `<p class="fix"><b>Fix:</b> ${esc(r.fix)}</p>` : ""}
      ${r.shots?.length ? `<div class="strip">${r.shots.map((s) => `<a class="shot" href="${esc(s)}" target="_blank"><img loading="lazy" src="${esc(s)}" alt=""><span class="cap">${esc(s.replace(/^shots\//, "").replace(/\.png$/, ""))}</span></a>`).join("")}</div>` : ""}
    </li>`).join("")}</ol></section>` : "";

  const groupHtml = sorted.map((g, i) => {
    const f = g[0].f;
    const where = [...new Set(g.map((o) => o.variant.variant))];
    const scr = [...new Set(g.map((o) => o.shot.name))];
    const firstByVariant = where.map((v) => g.find((o) => o.variant.variant === v)!).slice(0, 4);
    return `<details class="finding" data-check="${esc(f.check)}" data-sev="${f.severity}"${i < 8 ? " open" : ""}>
      <summary><span class="sev ${f.severity}">${f.severity}</span><span class="chk">${esc(CHECK_NAMES[f.check] ?? f.check)}</span> ${esc(f.message)}
      <span class="muted"> · ${g.length}× on ${where.length} device${where.length > 1 ? "s" : ""}, ${scr.length} screen${scr.length > 1 ? "s" : ""}</span></summary>
      <p class="muted mono">${esc(f.where)}</p>
      <p class="muted">Screens: ${scr.map(esc).join(" · ")}</p>
      <p class="muted">Devices: ${where.map(esc).join(" · ")}</p>
      <div class="strip">${firstByVariant.map((o) => `<figure>${shotWithBox(o)}<figcaption>${esc(o.variant.variant)} · ${esc(o.shot.screen)}${o.f.end ? " (end)" : ""}</figcaption></figure>`).join("")}</div>
    </details>`;
  }).join("");

  const gallery = screens.map((id) => {
    const row = run.results.map((v) => ({ v, s: v.shots.find((x) => x.screen === id) })).filter((x) => x.s);
    const name = row[0]?.s?.name ?? id;
    return `<details class="screen" id="s-${esc(id)}"><summary><b>${esc(name)}</b> <span class="muted">${esc(id)} · ${row.reduce((n, x) => n + x.s!.findings.length, 0)} findings${row.some((x) => x.s!.changed || x.s!.bottomChanged) ? " · <span class=chg>changed</span>" : ""}</span></summary>
      <div class="strip">${row.map(({ v, s }) => [s!.file, s!.bottomFile].filter(Boolean).map((file, k) => `<figure><a class="shot${(k ? s!.bottomChanged : s!.changed) ? " changed" : ""}" href="${esc(file)}" target="_blank"><img loading="lazy" src="${esc(file)}" alt=""></a><figcaption>${esc(v.variant)}${k ? " · end" : ""}${s!.findings.length && !k ? ` · ${s!.findings.length}` : ""}</figcaption></figure>`).join("")).join("")}</div>
    </details>`;
  }).join("");

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Knowledge Path · UI audit · ${esc(run.at.slice(0, 16).replace("T", " "))}</title>
<style>
:root { color-scheme: light dark; --bg: #f7f7f8; --card: #fff; --ink: #1d1d1f; --muted: #6e6e73; --edge: #e3e3e8; --hi: #c4302b; --md: #b25e00; --lo: #4a6fa5; --acc: #9c2f5a; }
@media (prefers-color-scheme: dark) { :root { --bg: #161618; --card: #1f1f22; --ink: #f2f2f4; --muted: #a0a0a8; --edge: #34343a; --hi: #ff6b61; --md: #f0a040; --lo: #8fb0e8; --acc: #f08db4; } }
* { box-sizing: border-box; } body { margin: 0; font: 15px/1.5 -apple-system, system-ui, sans-serif; background: var(--bg); color: var(--ink); }
main { max-width: 1400px; margin: 0 auto; padding: 32px 24px 80px; } h1 { font-size: 26px; margin: 0 0 4px; } h2 { font-size: 20px; margin: 40px 0 8px; } h2 small { color: var(--muted); font-weight: 500; }
.muted { color: var(--muted); } .mono { font: 12px ui-monospace, Menlo, monospace; word-break: break-all; }
.stats { display: flex; flex-wrap: wrap; gap: 12px; margin: 16px 0; } .stat { background: var(--card); border: 1px solid var(--edge); border-radius: 12px; padding: 10px 16px; min-width: 120px; } .stat b { display: block; font-size: 22px; }
.sev { display: inline-block; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; padding: 1px 7px; border-radius: 6px; margin-right: 8px; color: #fff; vertical-align: 1px; }
.sev.high { background: var(--hi); } .sev.medium { background: var(--md); } .sev.low { background: var(--lo); }
.chk { font-weight: 600; margin-right: 6px; }
details { background: var(--card); border: 1px solid var(--edge); border-radius: 12px; padding: 10px 14px; margin: 8px 0; } summary { cursor: pointer; }
details > p { margin: 6px 0; }
.strip { display: flex; gap: 12px; overflow-x: auto; padding: 8px 0 4px; align-items: flex-start; }
figure { margin: 0; flex: none; } figcaption { font-size: 12px; color: var(--muted); margin-top: 4px; max-width: 260px; }
.shot { position: relative; display: block; flex: none; border: 1px solid var(--edge); border-radius: 8px; overflow: hidden; line-height: 0; }
.shot img { width: 240px; height: auto; display: block; } .screen .shot img { width: 200px; }
.shot .box { position: absolute; outline: 2px solid #ff2d55; background: rgba(255,45,85,.15); border-radius: 2px; }
.shot.changed { outline: 3px solid var(--acc); } .chg { color: var(--acc); font-weight: 600; }
.shot .cap { position: absolute; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,.6); color: #fff; font-size: 11px; line-height: 1.4; padding: 2px 6px; }
.review { padding-left: 22px; } .review li { background: var(--card); border: 1px solid var(--edge); border-radius: 12px; padding: 12px 16px; margin: 10px 0; } .review p { margin: 6px 0; } .fix { color: var(--muted); }
.filters { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; } .filters button { font: inherit; font-size: 13px; border: 1px solid var(--edge); background: var(--card); color: var(--ink); border-radius: 999px; padding: 4px 12px; cursor: pointer; } .filters button[aria-pressed=true] { background: var(--acc); color: #fff; border-color: transparent; }
nav.toc a { color: var(--acc); margin-right: 16px; }
</style></head><body><main>
<h1>Knowledge Path · UI audit</h1>
<p class="muted">${esc(new Date(run.at).toLocaleString("en-GB"))} · ${run.seconds}s · ${run.results.length} device/theme runs · ${screens.length} screens · a made-up test vault${run.prev ? ` · ${changed} screenshots changed since the run before (outlined)` : ""}</p>
<p class="muted">Devices: ${run.results.map((r) => `${esc(r.variant)}`).join(" · ")}. ${run.results.some((r) => !r.safeOk) ? "This Chrome couldn't emulate the safe areas (notch, home indicator); those checks use the device's numbers only." : "Safe areas (notch, home indicator) emulated."}</p>
<nav class="toc">${review.length ? `<a href="#review">My review</a>` : ""}<a href="#auto">Automatic findings</a><a href="#errors">Console errors</a><a href="#gallery">Every screen</a></nav>
<div class="stats"><div class="stat"><b>${counts.high}</b>high</div><div class="stat"><b>${counts.medium}</b>medium</div><div class="stat"><b>${counts.low}</b>low</div><div class="stat"><b>${errors.size}</b>console errors</div>${review.length ? `<div class="stat"><b>${review.length}</b>from my review</div>` : ""}</div>
<div id="review">${reviewHtml}</div>
<section id="auto"><h2>Automatic findings <small>${sorted.length} kinds, ${occs.length} in all</small></h2>
<p class="muted">Rules a page can be checked by. Each is one problem at one place, with where else it shows; a red box marks it on the screenshot. Some are false alarms: my review says which matter.</p>
<div class="filters" id="filters"><button aria-pressed="true" data-f="">All</button>${[...byCheck].map(([c, n]) => `<button aria-pressed="false" data-f="${esc(c)}">${esc(CHECK_NAMES[c] ?? c)} ${n}</button>`).join("")}</div>
${groupHtml || "<p>None.</p>"}</section>
<section id="errors"><h2>Console errors <small>${errors.size}</small></h2>
${[...errors].map(([e, w]) => `<details><summary class="mono">${esc(e)}</summary><p class="muted">${[...new Set(w)].slice(0, 40).map(esc).join(" · ")}</p></details>`).join("") || "<p>None.</p>"}</section>
<section id="gallery"><h2>Every screen <small>${screens.length}</small></h2>${gallery}</section>
</main><script>
document.getElementById("filters").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  for (const x of document.querySelectorAll("#filters button")) x.setAttribute("aria-pressed", String(x === b));
  for (const d of document.querySelectorAll(".finding")) d.hidden = !!b.dataset.f && d.dataset.check !== b.dataset.f;
});
</script></body></html>`;
  writeFileSync(join(runDir, "report.html"), html);
}

/** A dozen screenshots a picture, per device run, for reading a run quickly: contact/<variant>-<n>.png. */
export async function writeContactSheets(runDir: string, results: VariantResult[]) {
  const dir = join(runDir, "contact");
  mkdirSync(dir, { recursive: true });
  const p = await Page.open({ id: "sheet", label: "", width: 1800, height: 1000, dpr: 1, touch: false, safe: { top: 0, bottom: 0, left: 0, right: 0 } }, join(runDir, "..", "..", "profiles", "contact"));
  try {
    for (const r of results) {
      const phone = r.width < 700;
      const cols = phone ? 6 : r.width < 1000 ? 4 : 3;
      const per = cols * 2;
      const tiles = r.shots.flatMap((s) => [{ f: s.file, cap: s.screen }, ...(s.bottomFile ? [{ f: s.bottomFile, cap: `${s.screen} (end)` }] : [])]);
      for (let i = 0, n = 1; i < tiles.length; i += per, n++) {
        const w = Math.floor((1800 - 16 * (cols + 1)) / cols);
        const h = Math.round((w * r.height) / r.width) + 22;
        const html = `<!DOCTYPE html><html><body style="margin:0;background:#888;font:13px -apple-system,sans-serif">
          <div style="display:grid;grid-template-columns:repeat(${cols},${w}px);gap:16px;padding:16px">${tiles.slice(i, i + per).map((t) =>
            `<div><div style="height:18px;color:#fff;white-space:nowrap;overflow:hidden">${esc(t.cap)}</div><img src="../${esc(t.f)}" style="width:${w}px;display:block;background:#fff"></div>`).join("")}</div></body></html>`;
        const file = join(dir, `${r.variant}-${n}.html`);
        writeFileSync(file, html);
        await p.setViewport(Math.ceil(tiles.slice(i, i + per).length / cols) * (h + 16) + 24, 1800);
        await p.send("Page.navigate", { url: `file://${file}` });
        await p.waitFor(`[...document.images].every((i) => i.complete)`, 15_000);
        await sleep(100);
        await p.screenshot(join(dir, `${r.variant}-${n}.png`));
      }
    }
  } finally { p.close(); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const latest = fileURLToPath(new URL("../../.ui-audit/latest", import.meta.url));
  writeReport(latest);
  console.log(join(latest, "report.html"));
}
