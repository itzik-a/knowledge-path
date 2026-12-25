/* Locked notes on a device (src/state/privacy.ts): "Lock this device" leaves no readable copy behind, unlocking opens
   every copy, a changed passphrase is all or nothing, and no reminder says a locked page's title. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FileRec } from "../src/state/db";
import { parseDoc } from "../shared/index.ts";
import { isSealed, openFile } from "../shared/private.ts";

const noop = () => {};
const h = vi.hoisted(() => ({ meta: new Map<string, unknown>(), disk: new Map<string, FileRec>(), rewrap: null as null | ((o: unknown, n: unknown) => Promise<void>) }));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: noop, removeItem: noop });
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop, toggle: noop } } });
vi.stubGlobal("location", { hash: "", origin: "https://hub.test", pathname: "/" });
vi.mock("../src/state/db", () => ({
  getMeta: async (k: string) => h.meta.get(k), setMeta: async (k: string, v: unknown) => void h.meta.set(k, v),
  loadAll: async () => [...h.disk.values()],
  saveFiles: async (put: FileRec[], del: string[]) => { for (const r of put) h.disk.set(r.path, r); for (const p of del) h.disk.delete(p); },
  allBlobs: async () => [], getBlob: async () => undefined, putBlob: async () => {}, deleteBlob: async () => {}, reopen: noop,
}));
vi.mock("../src/state/hubsync", async (orig) => ({ ...(await orig<typeof import("../src/state/hubsync")>()), rewrapVaultKey: async (o: unknown, n: unknown) => h.rewrap?.(o, n) }));

const PASS = "a long passphrase";
const text = (body: string, lock = true) => `---\ntitle: Diagnosis\n${lock ? "private: true\n" : ""}---\n${body}\n`;
const rec = (r: Partial<FileRec> & { path: string; content: string }): FileRec => ({ dirty: false, mtime: 1, rev: 1, ...r });

async function start(...files: FileRec[]) {
  h.disk = new Map(files.map((f) => [f.path, f]));
  const s = await import("../src/state/store");
  await s.init([0]);
  s.noStamps();
  const pass = await import("../src/lib/passphrase");
  await pass.savePassphrase(PASS);
  return { s, pass, privacy: await import("../src/state/privacy") };
}
beforeEach(() => { vi.resetModules(); h.meta.clear(); h.rewrap = null; });

describe("Lock this device", () => {
  it("leaves no readable copy of a locked note on the disk: not what was sent, nor synced, nor deleted", async () => {
    const { s, pass, privacy } = await start(
      rec({ path: "Notes/A.md", content: text("SECRET now"), base: text("SECRET before"), baseSha: "a.1", sent: text("SECRET sent"), dirty: true }),
      rec({ path: "Notes/B.md", content: text("SECRET same"), base: text("SECRET when it was open", false), baseSha: "b.1", dirty: true }),
      rec({ path: "Notes/Gone.md", content: text("SECRET deleted"), base: text("SECRET deleted"), baseSha: "g.1", dirty: true, deleted: true }),
      rec({ path: "Notes/Open.md", content: "not locked\n", base: "not locked\n", baseSha: "o.1" }),
    );
    await privacy.lockDevice();
    await s.flush();
    expect(JSON.stringify([...h.disk.values()])).not.toContain("SECRET");
    expect(h.disk.get("Notes/Open.md")!.content).toBe("not locked\n");
    expect(pass.getPassphrase()).toBeNull();
    // still known to be in the vault, and the deletion still goes out
    expect(h.disk.get("Notes/B.md")).toMatchObject({ base: "", baseSha: "b.1", dirty: true });
    expect(h.disk.get("Notes/Gone.md")).toMatchObject({ deleted: true, dirty: true, baseSha: "g.1" });
  });

  it("and the passphrase opens every copy again", async () => {
    const { s, privacy } = await start(rec({ path: "Notes/A.md", content: text("now"), base: text("before"), baseSha: "a.1", sent: text("sent"), dirty: true }));
    await privacy.lockDevice();
    expect(isSealed(s.getRecord("Notes/A.md")!.content)).toBe(true);
    expect(await privacy.enterPassphrase("not the passphrase")).toBe(false);
    expect(await privacy.enterPassphrase(PASS)).toBe(true);
    expect(s.getRecord("Notes/A.md")).toMatchObject({ content: text("now"), base: text("before"), sent: text("sent"), dirty: true });
  });
});

describe("a locked note's file name", () => {
  it("says nothing of its old name or the passphrase: another each time", async () => {
    const names = new Set<string>();
    for (let i = 0; i < 2; i++) {
      vi.resetModules();
      const { privacy } = await start(rec({ path: "Notes/Diagnosis.md", content: "SECRET\n" }));
      names.add(await privacy.setPrivate("Notes/Diagnosis.md", true));
    }
    expect(names.size).toBe(2);
    for (const n of names) expect(n).toMatch(/^Notes\/Locked [0-9a-f]{8}\.md$/);
  });
  it("and the key they were made with until 2026-12-25 goes from a device that kept one", async () => {
    const { passKeysOf } = await import("../shared/private.ts");
    const kept = { ...(await passKeysOf(PASS)), hmac: "a CryptoKey" };
    h.meta.set("passKeys", kept);
    const pass = await import("../src/lib/passphrase");
    await pass.loadPassphrase();
    expect(pass.getPassphrase()).toEqual({ id: kept.id, pbkdf2: kept.pbkdf2 });
    expect(h.meta.get("passKeys")).toEqual({ id: kept.id, pbkdf2: kept.pbkdf2 });
  });
});

describe("a new passphrase", () => {
  const opens = async (k: unknown, p: string) => {
    const { sealFile } = await import("../shared/private.ts");
    return (await openFile(await sealFile(text("x"), k as never), p)) === text("x");
  };
  it("changes nothing when the vault's key can't be wrapped with it", async () => {
    const { s, pass, privacy } = await start(rec({ path: "Notes/A.md", content: text("now"), base: text("now"), baseSha: "a.1" }));
    h.rewrap = async () => { throw new Error("offline"); };
    await expect(privacy.changePassphrase("another passphrase")).rejects.toThrow("offline");
    expect(await opens(pass.getPassphrase(), PASS)).toBe(true);
    expect(s.getRecord("Notes/A.md")!.dirty).toBe(false);
  });
  it("is taken once that worked, and every locked note goes out again with it", async () => {
    const { s, pass, privacy } = await start(rec({ path: "Notes/A.md", content: text("now"), base: text("now"), baseSha: "a.1" }));
    let before = false;
    h.rewrap = async () => { before = await opens(pass.getPassphrase(), PASS); };
    await privacy.changePassphrase("another passphrase");
    expect(before).toBe(true); // the vault's key first
    expect(await opens(pass.getPassphrase(), "another passphrase")).toBe(true);
    expect(s.getRecord("Notes/A.md")!.dirty).toBe(true);
  });
});

describe("a locked page's reminder", () => {
  const doc = (path: string, fm: string) => parseDoc(path, `---\n${fm}\n---\nfirst line\n`);
  it("never says the title kept inside it, with the passphrase or without", async () => {
    const { noteIn, bookingAlertsIn } = await import("../src/state/reminders");
    const remind = "remind: 2026-12-30T09:00";
    const locked = noteIn(doc("Notes/Locked 3f9a2c1b.md", `private: true\ntitle: Diagnosis\n${remind}`));
    const named = noteIn(doc("Notes/Dentist.md", `private: true\ntitle: Diagnosis\n${remind}`));
    for (const n of [locked, named]) {
      expect(JSON.stringify(n)).not.toContain("Diagnosis");
      expect(n!.body).toBeUndefined();
    }
    expect(locked!.title).toBe("A locked note");
    expect(named!.title).toBe("Dentist"); // its file name, which the vault shows anyway
    expect(noteIn(doc("Notes/Dentist.md", `title: Checkup\n${remind}`))).toMatchObject({ title: "Checkup", body: "first line" });
    const alerts = (lock: string) => bookingAlertsIn(doc("Trips/Rome.md", `${lock}title: Surprise for Dana\nalerts:\n  - "✈️ 2026-12-30T06:10 | 2026-12-29T18:00"`));
    expect(JSON.stringify(alerts("private: true\n"))).not.toContain("Surprise");
  });
});
