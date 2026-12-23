/* Removing a PDF or an EPUB (src/state/pdfs.ts removePdf): the vault's copy of a file this device never downloaded is
   the only one it knows of, so it stays until Undo has gone. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  blobs: new Map<string, { path: string; uploaded: boolean; blob: Blob; size: number; added: number }>(),
  vault: {} as Record<string, string>, deleted: [] as string[], docs: new Map<string, { fm: Record<string, unknown> }>(),
}));
vi.mock("../src/state/db", () => ({
  allBlobs: async () => [...h.blobs.values()], getBlob: async (p: string) => h.blobs.get(p),
  putBlob: async (b: { path: string }) => void h.blobs.set(b.path, b as never), deleteBlob: async (p: string) => void h.blobs.delete(p),
}));
vi.mock("../src/state/store", () => ({ getIndex: () => ({ docs: h.docs }) }));
vi.mock("../src/state/actions", () => ({ createResource: () => "", patchResource: () => {} }));
vi.mock("../src/state/hubsync", () => ({ HUB_FILE_LIMIT: 1e9 }));
vi.mock("../src/state/sync", () => ({
  deleteVaultFile: async (p: string) => { h.deleted.push(p); delete h.vault[p]; }, fetchVaultFile: async () => new Blob(), putVaultFile: async (p: string) => { h.vault[p] = "new"; return "new"; },
  vaultConnected: () => true, onSynced: () => () => {}, otherFiles: () => h.vault,
}));

const P = "PDFs/Book.pdf";
let m: typeof import("../src/state/pdfs");
beforeEach(async () => {
  vi.resetModules(); vi.useFakeTimers();
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  h.blobs.clear(); h.docs.clear(); h.deleted = []; h.vault = { [P]: "f.1" };
  m = await import("../src/state/pdfs");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("a PDF only in the vault", () => {
  it("is still there while Undo shows, and Undo keeps it", async () => {
    const undo = await m.removePdf(P);
    expect(m.unlinkedPdfs()).toEqual([]); // not offered as a file without a page meanwhile
    await vi.advanceTimersByTimeAsync(6000);
    expect(h.deleted).toEqual([]);
    undo();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.vault).toEqual({ [P]: "f.1" });
    expect(m.unlinkedPdfs()).toEqual([P]);
  });
  it("goes once Undo has gone", async () => {
    await m.removePdf(P);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.deleted).toEqual([P]);
  });
  it("stays when a page names it again meanwhile", async () => {
    await m.removePdf(P);
    h.docs.set("Resources/Book.md", { fm: { pdf: P } });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.deleted).toEqual([]);
  });
});

it("a PDF kept here goes at once, and Undo puts it back from here", async () => {
  h.blobs.set(P, { path: P, uploaded: true, blob: new Blob(["pdf"]), size: 3, added: 1 });
  const undo = await m.removePdf(P);
  expect([h.blobs.size, h.deleted]).toEqual([0, [P]]);
  undo();
  await vi.advanceTimersByTimeAsync(1000);
  expect(h.blobs.get(P)).toMatchObject({ path: P });
});
