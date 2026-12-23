/* Back up now and restore (src/state/backup.ts, PLAN.md §43 milestone 176), with the store and the service stood in. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keysFrom, newMaster, wrapMaster, type VaultKeys } from "../shared/sealed.ts";

const vault = new Map<string, string>();
const big = new Map<string, Uint8Array>();
let keys: VaultKeys;
let wrapped = "";
const sent: string[] = [];

vi.mock("../src/state/hubsync", () => ({
  HubError: class extends Error {},
  vaultKeys: () => keys,
  hubApi: () => async (_m: string, path: string) => (path === "/v/keys" ? { wrapped } : null),
}));
vi.mock("../src/state/store", () => ({
  allRecords: () => [...vault].map(([path, content]) => ({ path, content })),
  readFile: (p: string) => vault.get(p),
  writeFile: (p: string, c: string) => { vault.set(p, c); },
  writeFiles: (c: { path: string; content: string }[]) => c.forEach((x) => vault.set(x.path, x.content)),
  removeFiles: (ps: string[]) => ps.forEach((p) => vault.delete(p)),
}));
vi.mock("../src/state/sync", () => ({
  otherFiles: () => Object.fromEntries([...big.keys()].map((p) => [p, "sha"])),
  fetchVaultFile: async (p: string) => new Blob([big.get(p)! as BlobPart]),
  putVaultFile: async (p: string, b: Blob) => { big.set(p, new Uint8Array(await b.arrayBuffer())); sent.push(p); return "sha"; },
  syncNow: async () => {},
}));
vi.mock("../src/state/db", () => ({ getBlob: async () => undefined }));
vi.mock("../src/lib/passphrase", () => ({ getPassphrase: () => null }));

const { backupLate, backupMade, lastBackup, LATER_MS, makeBackup, openBackup, restoreBackup, shareLastBackup } = await import("../src/state/backup");

describe("backups", () => {
  beforeEach(async () => {
    vault.clear(); big.clear(); sent.length = 0;
    const master = newMaster();
    keys = await keysFrom(master);
    wrapped = await wrapMaster(master, "correct horse");
    vault.set("Notes/A.md", "alpha\n");
    vault.set("Journal/2026/2026-12-17.md", "---\nprivate: true\n---\nsecret day\n");
    big.set("PDFs/x.pdf", new Uint8Array([37, 80, 68, 70, 1, 2, 3]));
  });

  it("seals the vault so it opens with the passphrase only, and puts back what's gone or changed", async () => {
    const file = await makeBackup(true);
    const raw = await file.text();
    expect(raw).not.toMatch(/alpha|secret day|Notes\/A/);
    expect(file.name).toMatch(/\.khbackup$/);
    expect(await openBackup(file, "wrong one")).toBeNull();
    expect(await openBackup(file)).toBeNull(); // no passphrase on this device

    vault.set("Notes/A.md", "alpha, edited\n");
    vault.delete("Journal/2026/2026-12-17.md");
    vault.set("Notes/New.md", "made since\n");
    big.clear();
    const o = (await openBackup(file, "correct horse"))!;
    expect(o.add).toEqual(["Journal/2026/2026-12-17.md"]);
    expect(o.change).toEqual(["Notes/A.md"]);
    expect(o.bigAdd).toEqual(["PDFs/x.pdf"]);
    const undo = await restoreBackup(o);
    expect(vault.get("Notes/A.md")).toBe("alpha\n");
    expect(vault.get("Journal/2026/2026-12-17.md")).toMatch(/secret day/);
    expect(vault.get("Notes/New.md")).toBe("made since\n");
    expect([...big.get("PDFs/x.pdf")!]).toEqual([37, 80, 68, 70, 1, 2, 3]);
    undo();
    expect(vault.get("Notes/A.md")).toBe("alpha, edited\n");
    expect(vault.has("Journal/2026/2026-12-17.md")).toBe(false);
  });

  it("leaves files out unless asked, and refuses what isn't a backup", async () => {
    const o = (await openBackup(await makeBackup(false), "correct horse"))!;
    expect(o.inside.big).toEqual({});
    await expect(openBackup(new Blob(["{}"]), "x")).rejects.toThrow(/isn't a Knowledge Hub backup/);
  });
});

describe("when Home asks for a backup", () => {
  const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 23, 12);
  const ls = new Map<string, string>();
  beforeEach(() => {
    ls.clear(); vault.clear();
    vi.stubGlobal("localStorage", { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("asks with none, or after 30 days, unless Later was tapped this week", () => {
    expect(backupLate(0, 0, NOW)).toBe(true);
    expect(backupLate(NOW - 29 * DAY, 0, NOW)).toBe(false);
    expect(backupLate(NOW - 31 * DAY, 0, NOW)).toBe(true);
    expect(backupLate(NOW - 31 * DAY, NOW + LATER_MS, NOW)).toBe(false);
    expect(backupLate(NOW - 31 * DAY, NOW + LATER_MS, NOW + LATER_MS)).toBe(true);
  });

  it("counts a backup made on another device, and keeps the other settings", () => {
    vault.set(".hub/settings.json", '{\n  "accent": "teal"\n}\n');
    backupMade(NOW);
    expect(JSON.parse(vault.get(".hub/settings.json")!)).toEqual({ accent: "teal", lastBackup: NOW });
    ls.clear(); // as on the other device: only the synced settings know
    expect(lastBackup()).toBe(NOW);
  });

  it("tells the others of a backup from before the date was shared, and never puts an older one over a newer", () => {
    ls.set("knowledgePath.lastBackup", String(NOW - DAY));
    shareLastBackup();
    expect(lastBackup({})).toBe(NOW - DAY);
    expect(JSON.parse(vault.get(".hub/settings.json")!).lastBackup).toBe(NOW - DAY);
    vault.set(".hub/settings.json", JSON.stringify({ lastBackup: NOW }));
    shareLastBackup();
    expect(JSON.parse(vault.get(".hub/settings.json")!).lastBackup).toBe(NOW);
  });
});
