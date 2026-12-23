/* The site's headers (public/_headers, read by Cloudflare Pages) against the page they protect: the
   Content-Security-Policy lets one inline script run, by its hash, so a changed script needs a new hash. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const block = /^\/\*\n((?:[ \t]+.*\n)+)/m.exec(read("public/_headers"))![1];
const policy = Object.fromEntries(/Content-Security-Policy: (.*)/.exec(block)![1].split(";").map((d) => {
  const [name, ...sources] = d.trim().split(/\s+/);
  return [name, sources];
}));
const inline = [...read("index.html").matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

describe("the Content-Security-Policy", () => {
  it("has the hash of every inline script in index.html, and no other", () => {
    const hashes = inline.map((s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`);
    expect(hashes.length).toBeGreaterThan(0);
    expect(policy["script-src"]).toEqual(["'self'", ...hashes]); // changed the script? put this hash in public/_headers
  });
  it("runs no other script: no inline, no eval, no other site; and nothing frames the app", () => {
    expect(policy["default-src"]).toEqual(["'self'"]);
    for (const d of ["object-src", "base-uri", "frame-ancestors"]) expect(policy[d], d).toEqual(["'none'"]);
    expect(JSON.stringify(policy["script-src"])).not.toMatch(/unsafe|https?:|\*|blob:|data:/);
  });
  it("frames the video sites the app embeds", () => {
    const used = [...read("shared/video.ts").matchAll(/https:\/\/(?:www\.youtube-nocookie\.com|player\.vimeo\.com)/g)].map((m) => m[0]);
    expect(used.length).toBeGreaterThan(0);
    for (const u of new Set(used)) expect(policy["frame-src"]).toContain(u);
  });
});
