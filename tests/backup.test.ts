/* Back up now and restore (src/state/backup.ts, PLAN.md §43 milestone 176), with the store and the service stood in. */
import { beforeEach, describe, expect, it, vi } from "vitest";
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

const { makeBackup, openBackup, restoreBackup } = await import("../src/state/backup");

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
