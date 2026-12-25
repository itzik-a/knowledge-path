/* What leaves the device as plain files (src/state/exportmd.ts, PLAN.md §55): locked notes and their sketches go sealed,
   in the .json as in the .zip, and come back readable where the passphrase is. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isSealed } from "../shared/private.ts";

const vault = new Map<string, string>();
const h = vi.hoisted(() => ({ pass: "correct horse" as string | null, sketches: [] as string[] }));
vi.mock("../src/state/store", () => ({
  subscribe: () => () => {}, unstamped: (f: () => void) => f(), writeFile: (p: string, c: string) => vault.set(p, c),
  allRecords: () => [...vault].map(([path, content]) => ({ path, content })),
  readFile: (p: string) => vault.get(p),
  writeFiles: (c: { path: string; content: string }[]) => c.forEach((x) => vault.set(x.path, x.content)),
}));
vi.mock("../src/state/sync", () => ({ otherFiles: () => ({}), fetchVaultFile: async () => new Blob([]) }));
vi.mock("../src/state/db", () => ({ getBlob: async () => undefined }));
vi.mock("../src/state/sketches", () => ({ lockedSketches: () => new Set(h.sketches) }));
vi.mock("../src/lib/passphrase", () => ({ getPassphrase: () => h.pass }));
const { exportJson, exportMarkdown, openJson } = await import("../src/state/exportmd");

const LOCKED = `---\ntitle: "My diagnosis"\nprivate: true\ntopics: []\n---\nWhat the doctor said\n`;
const SKETCH = `<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 2 secretline"/></svg>`;
beforeEach(() => {
  h.pass = "correct horse"; h.sketches = ["Sketches/a.svg"];
  vault.clear();
  vault.set("Notes/Open.md", "Anyone may read this\n");
  vault.set("Notes/Locked 0a1b2c3d.md", LOCKED);
  vault.set("Journal/2026/2026-12-24.md", "---\nprivate: yes\n---\nA private day\n");
  vault.set("Sketches/a.svg", SKETCH);
  vault.set("Sketches/b.svg", SKETCH.replace("secretline", "open"));
});
const SECRETS = /diagnosis|doctor|private day|secretline/;

describe("the files' names", () => {
  it("have this device's day, also just after midnight", async () => {
    const tz = process.env.TZ;
    process.env.TZ = "Asia/Tokyo"; // nine hours ahead of UTC
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 26, 0, 30) });
    try {
      expect((await exportJson()).file.name).toBe("knowledge-path-2026-12-26.json");
      expect((await exportMarkdown(false)).file.name).toBe("Knowledge Hub 2026-12-26.zip");
    } finally { vi.useRealTimers(); if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  });
});

describe("Export backup", () => {
  it("keeps locked notes, their titles and their sketches locked", async () => {
    const out = await exportJson();
    const text = await out.file.text();
    expect(text).not.toMatch(SECRETS);
    expect(text).toContain("Anyone may read this");
    expect(out).toMatchObject({ files: 5, locked: 3, left: [] });
    expect(isSealed((JSON.parse(text) as { files: Record<string, string> }).files["Notes/Locked 0a1b2c3d.md"])).toBe(true);
  });
  it("comes back as it was with the passphrase, and stays locked without it", async () => {
    const text = await (await exportJson()).file.text(), before = new Map(vault);
    expect(await openJson(text)).toMatchObject({ missing: 0, differ: 0 });
    vault.clear();
    const o = await openJson(text);
    expect(o).toMatchObject({ missing: 5, differ: 0 });
    o.add();
    expect(new Map([...vault].sort())).toEqual(new Map([...before].sort()));
    vault.clear(); h.pass = null;
    (await openJson(text)).add();
    expect(isSealed(vault.get("Notes/Locked 0a1b2c3d.md")!)).toBe(true);
    expect([...vault.values()].join("\n")).not.toMatch(SECRETS);
  });
  it("leaves out what this device can't lock, and says so", async () => {
    h.pass = null;
    const out = await exportJson();
    expect(await out.file.text()).not.toMatch(SECRETS);
    expect(out.left.sort()).toEqual(["Journal/2026/2026-12-24.md", "Notes/Locked 0a1b2c3d.md", "Sketches/a.svg"]);
  });
  it("locks the food log too, when it isn't locked here, and brings it back as it was", async () => {
    vault.set(".hub/settings.json", '{ "foodOpen": true }');
    vault.set("Nutrition/2026/2026-12-25.md", "## Lunch\n- 100 g tofu\n");
    const text = await (await exportJson()).file.text();
    expect(text).not.toContain("tofu");
    expect(await openJson(text)).toMatchObject({ missing: 0, differ: 0 });
    vault.delete("Nutrition/2026/2026-12-25.md");
    (await openJson(text)).add();
    expect(vault.get("Nutrition/2026/2026-12-25.md")).toBe("## Lunch\n- 100 g tofu\n");
    h.pass = null;
    expect((await exportJson()).left).toContain("Nutrition/2026/2026-12-25.md");
  });
  it("reads the older backups, and nothing else", async () => {
    vault.clear();
    const o = await openJson(JSON.stringify({ app: "knowledge-path", files: { "Notes/Old.md": "old\n", "Notes/Bad.md": 5 } }));
    expect(o.missing).toBe(1);
    await expect(openJson(`{"files":null}`)).rejects.toThrow("isn't a Knowledge Hub backup");
    await expect(openJson("null")).rejects.toThrow("isn't a Knowledge Hub backup");
  });
});

it("Export as Markdown keeps the same ones locked", async () => {
  const out = await exportMarkdown(false);
  const raw = new TextDecoder("latin1").decode(await out.file.arrayBuffer());
  expect(raw).toContain("Anyone may read this"); // (kept as it is in the .zip, so this can tell)
  expect(raw).not.toMatch(SECRETS);
  expect(out).toMatchObject({ files: 5, locked: 3, left: [] });
});
