/* PLAN.md §43: the vault sealed for the sync service (shared/sealed.ts), and two devices syncing through a stand-in
   for hub-sync (its semantics: changes since #N, all-or-nothing pushes against each file's version) with the real
   sync engine behind src/state/hubsync.ts serviceRemote. */
import { describe, expect, it, vi } from "vitest";
import {
  fileIdOf, keysFrom, manifestText, newFid, newMaster, openChunk, openFileBody, readManifest, sealChunk, sealFileBody, unwrapMaster, wrapMaster,
  type VaultKeys,
} from "../shared/sealed.ts";
import { passKeysOf } from "../shared/private.ts";
import { syncOnce, type LocalStore, type SyncState } from "../src/lib/vaultsync.ts";
import { HubError, knownVersion, serviceRemote, type Api, type Mirror } from "../src/state/hubsync.ts";

const b64u = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const unb64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

describe("sealing", () => {
  it("wraps the master with the passphrase (typed or kept as keys)", async () => {
    const m = newMaster();
    const w = await wrapMaster(m, await passKeysOf("pw"));
    expect(w.startsWith("mv1:")).toBe(true);
    expect(await unwrapMaster(w, "pw")).toEqual(m);
    expect(await unwrapMaster(w, "nope")).toBeNull();
  });

  it("names a path the same way with the same key, differently with another; hides the path", async () => {
    const m = newMaster();
    const [a, b, c] = [await keysFrom(m), await keysFrom(m), await keysFrom(newMaster())];
    const id = await fileIdOf(a, "Journal/2026/2026-12-17.md");
    expect(id).toMatch(/^[0-9a-f]{32}$/);
    expect(await fileIdOf(b, "Journal/2026/2026-12-17.md")).toBe(id);
    expect(await fileIdOf(c, "Journal/2026/2026-12-17.md")).not.toBe(id);
    const sealed = await sealFileBody(a, id, "Journal/2026/2026-12-17.md", "Dear diary ".repeat(50));
    expect(Buffer.from(sealed).toString("latin1")).not.toContain("diary");
    expect(sealed.length).toBeLessThan(300); // compressed
    expect(await openFileBody(b, id, sealed)).toEqual({ path: "Journal/2026/2026-12-17.md", text: "Dear diary ".repeat(50) });
    await expect(openFileBody(c, id, sealed)).rejects.toThrow();
    await expect(openFileBody(a, await fileIdOf(a, "other.md"), sealed)).rejects.toThrow(); // moved to another id
    const t = sealed.slice(); t[t.length - 1] ^= 1;
    await expect(openFileBody(a, id, t)).rejects.toThrow();
  });

  it("seals chunks to their file and place, and reads manifests", async () => {
    const k = await keysFrom(newMaster());
    const fid = newFid();
    const bytes = crypto.getRandomValues(new Uint8Array(1000));
    const s = await sealChunk(k, fid, 3, bytes);
    expect(await openChunk(k, fid, 3, s)).toEqual(bytes);
    await expect(openChunk(k, fid, 4, s)).rejects.toThrow();
    const text = manifestText({ fid, size: 1000, chunks: 1, type: "application/pdf" });
    expect(readManifest(text)).toEqual({ fid, size: 1000, chunks: 1, type: "application/pdf" });
    expect(readManifest("# a note")).toBeNull();
  });
});

/** hub-sync's vault routes, in memory. */
class FakeService {
  files = new Map<string, { ver: number; body: string | null; seq: number }>();
  seq = 0;
  pushes = 0;
  epoch = "0";
  api(): Api {
    return (async (method: string, path: string, body?: any) => {
      const url = new URL("https://x" + path);
      if (method === "GET" && url.pathname === "/v/changes") {
        const since = Number(url.searchParams.get("since"));
        const changes = [...this.files].filter(([, f]) => f.seq > since).sort((a, b) => a[1].seq - b[1].seq).map(([id, f]) => ({ id, ver: f.ver, body: f.body, at: 0 }));
        return { seq: this.seq, changes, more: false, epoch: this.epoch };
      }
      if (method === "POST" && url.pathname === "/v/push") {
        this.pushes++;
        const conflicts = body.changes.filter((c: { id: string; base: number }) => (this.files.get(c.id)?.ver ?? 0) !== c.base);
        if (conflicts.length) {
          const e = new HubError("changed meanwhile", 409) as HubError & { data?: unknown };
          e.data = { conflicts: conflicts.map((c: { id: string }) => ({ id: c.id, ver: this.files.get(c.id)?.ver ?? 0 })) };
          throw e;
        }
        const vers: Record<string, number> = {};
        for (const c of body.changes) {
          const cur = this.files.get(c.id);
          if (!cur && c.body == null) continue;
          const ver = (cur?.ver ?? 0) + 1;
          this.files.set(c.id, { ver, body: c.body, seq: ++this.seq });
          vers[c.id] = ver;
        }
        return { seq: this.seq, vers };
      }
      throw new Error(`fake service: ${method} ${path}`);
    }) as Api;
  }
  /** What the service holds, opened with the vault's keys: path → text. */
  async open(k: VaultKeys) {
    const out: Record<string, string> = {};
    for (const [id, f] of this.files) if (f.body) { const o = await openFileBody(k, id, unb64u(f.body)); out[o.path] = o.text; }
    return out;
  }
  /** Another device's edit, straight in. */
  async put(k: VaultKeys, path: string, text: string | null) {
    const id = await fileIdOf(k, path);
    const cur = this.files.get(id);
    this.files.set(id, { ver: (cur?.ver ?? 0) + 1, body: text == null ? null : b64u(await sealFileBody(k, id, path, text)), seq: ++this.seq });
  }
}

type Store = typeof import("../src/state/store.ts");
async function device(svc: FakeService, k: VaultKeys) {
  vi.resetModules();
  const s = (await import("../src/state/store.ts")) as Store;
  s.memoryOnly();
  s.noStamps();
  await s.init();
  const local: LocalStore = { records: s.allRecords, get: s.getRecord, applyRemote: s.applyRemote, settle: s.settle, sending: s.markSent, add: (p, c) => s.writeFile(p, c) };
  const mirror: Mirror = { seq: 0, files: {} };
  const d = {
    s, mirror, state: {} as SyncState,
    async sync() { const r = await syncOnce(serviceRemote(svc.api(), k, mirror), local, d.state); d.state = r.state; return r; },
  };
  return d;
}

describe("two devices through the sync service", () => {
  it("sends what one writes to the other, sealed, and only changes after that", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    await mac.sync(); // the starter vault goes up
    mac.s.writeFile("Notes/Plan.md", "# Plan\n\nOne\n");
    await mac.sync();
    const held = await svc.open(k);
    expect(held["Notes/Plan.md"]).toBe("# Plan\n\nOne\n");
    expect([...svc.files.values()].every((f) => !f.body || !Buffer.from(unb64u(f.body)).toString("latin1").includes("Plan"))).toBe(true);

    const phone = await device(svc, k);
    await phone.sync();
    expect(phone.s.readFile("Notes/Plan.md")).toBe("# Plan\n\nOne\n");
    // nothing new: nothing pushed, nothing pulled
    const before = svc.pushes;
    const r = await phone.sync();
    expect([r.pulled, r.pushed, svc.pushes]).toEqual([0, 0, before]);
  });

  it("merges edits from both sides, and keeps a conflict copy when the same line changed", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/List.md", "a\nb\nc\n");
    await mac.sync();
    const phone = await device(svc, k);
    await phone.sync();
    mac.s.writeFile("Notes/List.md", "A\nb\nc\n");
    phone.s.writeFile("Notes/List.md", "a\nb\nC\n");
    await mac.sync();
    await phone.sync();
    expect(phone.s.readFile("Notes/List.md")).toBe("A\nb\nC\n");
    await mac.sync();
    expect(mac.s.readFile("Notes/List.md")).toBe("A\nb\nC\n");

    mac.s.writeFile("Notes/List.md", "A\nB1\nC\n");
    phone.s.writeFile("Notes/List.md", "A\nB2\nC\n");
    await mac.sync();
    const r = await phone.sync();
    expect(r.conflicts).toHaveLength(1);
    expect(phone.s.readFile("Notes/List.md")).toBe("A\nB1\nC\n");
    expect(phone.s.readFile(r.conflicts[0])).toBe("A\nB2\nC\n");
  });

  it("takes another device's change made between its read and its push (a refused push, then a merge)", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Race.md", "one\ntwo\n");
    await mac.sync();
    mac.s.writeFile("Notes/Race.md", "ONE\ntwo\n");
    // someone else edits the same file while this device is about to push
    const api = svc.api();
    let raced = false;
    const racing: Api = (async (m: string, p: string, b?: unknown) => {
      if (m === "POST" && !raced) { raced = true; await svc.put(k, "Notes/Race.md", "one\nTWO\n"); }
      return api(m, p, b);
    }) as Api;
    const r = await syncOnce(serviceRemote(racing, k, mac.mirror), { records: mac.s.allRecords, get: mac.s.getRecord, applyRemote: mac.s.applyRemote, settle: mac.s.settle, sending: mac.s.markSent, add: (p, c) => mac.s.writeFile(p, c) }, mac.state);
    mac.state = r.state;
    expect(mac.s.readFile("Notes/Race.md")).toBe("ONE\nTWO\n");
    expect((await svc.open(k))["Notes/Race.md"]).toBe("ONE\nTWO\n");
  });

  it("a name with half an emoji in it is mended to one file with a name that opens, on both", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Party \uD83C.md", "the text\n");
    await mac.sync(); // as an older version made it: the name travels as it is
    const phone = await device(svc, k);
    await phone.sync();
    const party = (d: typeof mac) => d.s.allRecords().filter((r) => !r.deleted && r.path.startsWith("Notes/Party")).map((r) => [r.path, r.content]);
    expect(party(phone)).toEqual([["Notes/Party \uD83C.md", "the text\n"]]);
    // both open with the new version, and sync
    expect([mac.s.mendNames(), phone.s.mendNames()]).toEqual([1, 1]);
    await mac.sync(); await phone.sync(); await mac.sync();
    expect(party(mac)).toEqual([["Notes/Party.md", "the text\n"]]);
    expect(party(phone)).toEqual(party(mac));
  });

  it("and with an edit to the old name from a device not updated yet, both texts stay", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Party \uD83C.md", "the text\n");
    await mac.sync();
    await svc.put(k, "Notes/Party \uD83C.md", "the text\nand a line\n");
    mac.s.mendNames();
    await mac.sync(); // the edit comes back under the old name…
    expect(mac.s.mendNames()).toBe(1); // …and is mended after the sync
    await mac.sync();
    const held = Object.entries(await svc.open(k)).filter(([p]) => p.startsWith("Notes/Party")).sort();
    expect(held).toEqual([["Notes/Party 2.md", "the text\nand a line\n"], ["Notes/Party.md", "the text\n"]]);
  });

  it("removes on the other device, and a removal there removes here", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Gone.md", "bye\n");
    await mac.sync();
    const phone = await device(svc, k);
    await phone.sync();
    phone.s.removeFiles(["Notes/Gone.md"]);
    await phone.sync();
    expect((await svc.open(k))["Notes/Gone.md"]).toBeUndefined();
    await mac.sync();
    expect(mac.s.readFile("Notes/Gone.md")).toBeUndefined();

    // a note by that name again, on either device: pushed from the deleted file's version, no conflict
    mac.s.writeFile("Notes/Gone.md", "back\n");
    await mac.sync();
    expect((await svc.open(k))["Notes/Gone.md"]).toBe("back\n");
    await phone.sync();
    expect(phone.s.readFile("Notes/Gone.md")).toBe("back\n");
    phone.s.removeFiles(["Notes/Gone.md"]);
    await phone.sync();
    await mac.sync();
    expect(mac.s.readFile("Notes/Gone.md")).toBeUndefined();
    phone.s.writeFile("Notes/Gone.md", "again\n");
    await phone.sync();
    await mac.sync();
    expect(mac.s.readFile("Notes/Gone.md")).toBe("again\n");
  });

  it("learns a deleted file's version from a refused push (a mirror from before it kept them)", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Old.md", "one\n");
    await mac.sync();
    mac.s.removeFiles(["Notes/Old.md"]);
    await mac.sync();
    delete mac.mirror.gone; // as an older mirror would be
    mac.mirror.seq = svc.seq; // and one that has read the deletion already
    mac.s.writeFile("Notes/Old.md", "two\n");
    const before = svc.pushes;
    await mac.sync(); // refused, learnt, sent again within the one sync
    expect(svc.pushes - before).toBe(2);
    expect((await svc.open(k))["Notes/Old.md"]).toBe("two\n");
  });

  it("follows the service back in time (a roll-back): its files as they were, what's made since gone", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Keep.md", "old\n");
    await mac.sync();
    const then = { files: new Map([...svc.files].map(([id, f]) => [id, { ...f }])), seq: svc.seq };
    mac.s.writeFile("Notes/Keep.md", "broken\n");
    mac.s.writeFile("Notes/Since.md", "new\n");
    await mac.sync();
    svc.files = then.files; svc.seq = then.seq; svc.epoch = "1"; // hub-sync's point-in-time recovery
    await mac.sync();
    expect(mac.s.readFile("Notes/Keep.md")).toBe("old\n");
    expect(mac.s.readFile("Notes/Since.md")).toBeUndefined();
    // and syncing goes on from there
    mac.s.writeFile("Notes/Keep.md", "fixed\n");
    await mac.sync();
    expect((await svc.open(k))["Notes/Keep.md"]).toBe("fixed\n");
  });

  it("lists a big file's manifest as a file the text sync doesn't carry", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const fid = newFid();
    await svc.put(k, "PDFs/Book.pdf", manifestText({ fid, size: 10, chunks: 1, type: "application/pdf" }));
    const mac = await device(svc, k);
    const r = await mac.sync();
    expect(Object.keys(r.other!)).toEqual(["PDFs/Book.pdf"]);
    expect(mac.mirror.files[await fileIdOf(k, "PDFs/Book.pdf")].manifest).toContain(fid);
    expect(mac.s.readFile("PDFs/Book.pdf")).toBeUndefined();
  });

  it("Undo of a removal that has already synced puts the note back, here and there", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Undo.md", "keep me\n");
    await mac.sync();
    const phone = await device(svc, k);
    await phone.sync();
    const undo = mac.s.removeFiles(["Notes/Undo.md"]);
    await mac.sync(); // a sync runs before the toast goes
    await phone.sync();
    expect(phone.s.readFile("Notes/Undo.md")).toBeUndefined();
    undo();
    expect(mac.s.readFile("Notes/Undo.md")).toBe("keep me\n");
    await mac.sync(); // this one used to take it away again
    await mac.sync();
    await phone.sync();
    for (const d of [mac, phone]) expect(d.s.readFile("Notes/Undo.md")).toBe("keep me\n");
    expect((await svc.open(k))["Notes/Undo.md"]).toBe("keep me\n");
  });

  it("Undo before the sync, or after an edit elsewhere brought the note back, loses neither text", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/A.md", "one\n");
    mac.s.writeFile("Notes/B.md", "one\n");
    await mac.sync();
    const phone = await device(svc, k);
    await phone.sync();
    mac.s.removeFiles(["Notes/A.md"])();
    await mac.sync();
    expect((await svc.open(k))["Notes/A.md"]).toBe("one\n");

    const undo = mac.s.removeFiles(["Notes/B.md"]);
    phone.s.writeFile("Notes/B.md", "one\ntwo from the phone\n");
    await phone.sync();
    await mac.sync(); // an edit beats a removal: the note is back
    undo();
    await mac.sync();
    expect(mac.s.readFile("Notes/B.md")).toBe("one\ntwo from the phone\n");
    expect((await svc.open(k))["Notes/B.md"]).toBe("one\ntwo from the phone\n");
  });

  it("says nothing about the vault's other files when it didn't read the list, rather than that there are none", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    await svc.put(k, "PDFs/Book.pdf", manifestText({ fid: newFid(), size: 10, chunks: 1, type: "application/pdf" }));
    const mac = await device(svc, k);
    expect(Object.keys((await mac.sync()).other!)).toEqual(["PDFs/Book.pdf"]);
    await mac.sync();
    expect((await mac.sync()).other).toBeUndefined();
    await svc.put(k, "PDFs/Book.pdf", null); // the last one, removed elsewhere: now there are none
    expect((await mac.sync()).other).toEqual({});
  });

  it("knows the version it read of a file, for a quick push from the right one", async () => {
    const svc = new FakeService();
    const k = await keysFrom(newMaster());
    const mac = await device(svc, k);
    mac.s.writeFile("Notes/Q.md", "one\n");
    await mac.sync();
    expect(knownVersion("Notes/Q.md", mac.mirror)).toBe(mac.s.getRecord("Notes/Q.md")!.baseSha);
    expect(knownVersion("Notes/None.md", mac.mirror)).toBeUndefined();
    // another device's edit is read into the mirror by a sync that then stops before merging it
    await svc.put(k, "Notes/Q.md", "theirs\n");
    await serviceRemote(svc.api(), k, mac.mirror).head(undefined);
    expect(knownVersion("Notes/Q.md", mac.mirror)).not.toBe(mac.s.getRecord("Notes/Q.md")!.baseSha); // so no quick push
  });
});
