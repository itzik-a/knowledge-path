/* The .zip writer (shared/zip.ts) read back by hand with Node's zlib, and the Markdown export (src/state/exportmd.ts)
   with the store stood in: locked notes go in locked, the rest as written. */
import { describe, expect, it, vi } from "vitest";
import { crc32 as nodeCrc, inflateRawSync } from "node:zlib";
import { crc32, makeZip } from "../shared/zip.ts";

/** Every entry of a .zip: from the central directory, each one's local header and data. */
async function readZip(blob: Blob): Promise<Map<string, Uint8Array>> {
  const b = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(b.buffer);
  const end = b.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const n = v.getUint16(end + 10, true);
  let at = v.getUint32(end + 16, true);
  const out = new Map<string, Uint8Array>();
  for (let i = 0; i < n; i++) {
    expect(v.getUint32(at, true)).toBe(0x02014b50);
    expect(v.getUint16(at + 8, true) & 0x0800).toBe(0x0800);
    const method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true);
    const nameLen = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = new TextDecoder().decode(b.subarray(at + 46, at + 46 + nameLen));
    expect(v.getUint32(local, true)).toBe(0x04034b50);
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const raw = b.subarray(start, start + packed);
    const data = method === 8 ? new Uint8Array(inflateRawSync(raw)) : raw;
    expect(data.length).toBe(size);
    expect(crc32(data)).toBe(crc);
    out.set(name, data);
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return out;
}

describe("the .zip writer", () => {
  it("computes the same CRC-32 as zlib", () => {
    const b = new TextEncoder().encode("Knowledge Hub ✓ שלום");
    expect(crc32(b)).toBe(nodeCrc(b));
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it("writes deflated and stored entries with UTF-8 names that read back byte for byte", async () => {
    const text = new TextEncoder().encode("# Stoicism\n\n" + "The obstacle is the way. ".repeat(200));
    const noise = crypto.getRandomValues(new Uint8Array(3000)); // doesn't shrink: stored
    const zip = await makeZip([
      { name: "Knowledge Hub/Topics/Stoicism.md", data: text },
      { name: "Knowledge Hub/Notes/מחשבות.md", data: new TextEncoder().encode("שלום\n") },
      { name: "Knowledge Hub/PDFs/x.pdf", data: noise },
      { name: "Knowledge Hub/empty.md", data: new Uint8Array() },
    ]);
    expect(zip.size).toBeLessThan(text.length + noise.length);
    const back = await readZip(zip);
    expect([...back.keys()]).toEqual(["Knowledge Hub/Topics/Stoicism.md", "Knowledge Hub/Notes/מחשבות.md", "Knowledge Hub/PDFs/x.pdf", "Knowledge Hub/empty.md"]);
    expect(back.get("Knowledge Hub/Topics/Stoicism.md")).toEqual(text);
    expect(new TextDecoder().decode(back.get("Knowledge Hub/Notes/מחשבות.md"))).toBe("שלום\n");
    expect(back.get("Knowledge Hub/PDFs/x.pdf")).toEqual(noise);
  });
});

const h = vi.hoisted(() => ({ records: [] as { path: string; content: string; deleted?: boolean }[], pass: "correct horse" as string | null }));
vi.mock("../src/state/store", () => ({ allRecords: () => h.records }));
vi.mock("../src/state/sync", () => ({ otherFiles: () => ({ "PDFs/a.pdf": "sha" }), fetchVaultFile: async () => new Blob([new Uint8Array([37, 80, 68, 70])]) }));
vi.mock("../src/state/db", () => ({ getBlob: async () => undefined }));
vi.mock("../src/state/sketches", () => ({ lockedSketches: () => new Set<string>() }));
vi.mock("../src/lib/passphrase", () => ({ getPassphrase: () => h.pass }));

describe("Export as Markdown", () => {
  const plain = "---\ntopics: [stoicism]\n---\nThe obstacle is the way.\n";
  const locked = "---\ntitle: \"Diary\"\nprivate: true\n---\nsecret words\n";

  it("puts notes in as written and locked ones locked, under one folder", async () => {
    const { exportMarkdown } = await import("../src/state/exportmd");
    const { isSealed } = await import("../shared/private.ts");
    h.pass = "correct horse";
    h.records = [
      { path: "Notes/Obstacle.md", content: plain },
      { path: "Notes/Locked 0a1b2c3d.md", content: locked },
      { path: "Notes/Gone.md", content: "x", deleted: true },
      { path: ".obsidian/app.json", content: "{}" },
    ];
    const r = await exportMarkdown(true);
    expect(r.files).toBe(2);
    expect(r.locked).toBe(1);
    expect(r.left).toEqual([]);
    const back = await readZip(r.file);
    expect([...back.keys()].sort()).toEqual(["Knowledge Hub/Notes/Locked 0a1b2c3d.md", "Knowledge Hub/Notes/Obstacle.md", "Knowledge Hub/PDFs/a.pdf"]);
    expect(new TextDecoder().decode(back.get("Knowledge Hub/Notes/Obstacle.md"))).toBe(plain);
    const out = new TextDecoder().decode(back.get("Knowledge Hub/Notes/Locked 0a1b2c3d.md"));
    expect(isSealed(out)).toBe(true);
    expect(out).not.toContain("secret words");
    expect(out).not.toContain("Diary");
  });

  it("leaves out a locked note it can't keep locked (no passphrase here)", async () => {
    const { exportMarkdown } = await import("../src/state/exportmd");
    h.pass = null;
    h.records = [{ path: "Notes/Obstacle.md", content: plain }, { path: "Notes/Locked 0a1b2c3d.md", content: locked }];
    const r = await exportMarkdown(false);
    expect(r.left).toEqual(["Notes/Locked 0a1b2c3d.md"]);
    expect([...(await readZip(r.file)).keys()]).toEqual(["Knowledge Hub/Notes/Obstacle.md"]);
  });
});
