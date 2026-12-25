/* What goes with a locked page (src/state/lockparts.ts, PLAN.md §55): locking a note locks its pictures, an essay's
   snapshots and the coach's feedback too, unlocking brings them back as they were, and a seed of a locked page never
   lands in an open one. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BlobRec, FileRec } from "../src/state/db";
import { isPrivateFile, isSealedFile, makeCodec } from "../shared/private.ts";
import { attachmentEmbeds, isAttachmentPath } from "../shared/attachments.ts";
import { readFeedback, writeFeedback } from "../shared/coach.ts";

const noop = () => {};
const h = vi.hoisted(() => ({
  meta: new Map<string, unknown>(), disk: new Map<string, unknown>(), blobs: new Map<string, unknown>(),
  /** the vault's files that aren't text, and what reached it, in order */
  vault: new Map<string, Blob>(), log: [] as string[], online: true, hold: null as null | Promise<void>,
  toasts: [] as { text: string; run?: () => void }[],
}));
vi.stubGlobal("localStorage", { getItem: () => null, setItem: noop, removeItem: noop });
vi.stubGlobal("window", { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible", documentElement: { classList: { add: noop, remove: noop, toggle: noop } } });
vi.stubGlobal("location", { hash: "", origin: "https://hub.test", pathname: "/" });
vi.mock("../src/state/db", () => ({
  getMeta: async (k: string) => structuredClone(h.meta.get(k)), setMeta: async (k: string, v: unknown) => void h.meta.set(k, structuredClone(v)),
  loadAll: async () => [...h.disk.values()],
  saveFiles: async (put: FileRec[], del: string[]) => { for (const r of put) h.disk.set(r.path, r); for (const p of del) h.disk.delete(p); },
  allBlobs: async () => [...h.blobs.values()], getBlob: async (p: string) => h.blobs.get(p), putBlob: async (r: BlobRec) => void h.blobs.set(r.path, r),
  deleteBlob: async (p: string) => void h.blobs.delete(p), reopen: noop,
}));
const offline = () => { if (!h.online) throw new Error("offline"); };
vi.mock("../src/state/sync", async (orig) => ({
  ...(await orig<typeof import("../src/state/sync")>()),
  otherFiles: () => Object.fromEntries([...h.vault.keys()].map((p) => [p, `sha of ${p}`])),
  fetchVaultFile: async (p: string) => { offline(); h.log.push(`get ${p}`); return h.vault.get(p)!; },
  putVaultFile: async (p: string, b: Blob) => { offline(); await h.hold; h.vault.set(p, b); h.log.push(`put ${p}`); return `sha of ${p}`; },
  deleteVaultFile: async (p: string) => { offline(); h.vault.delete(p); h.log.push(`delete ${p}`); },
  vaultConnected: () => true, syncNow: async () => {}, whenIdle: async () => {},
}));
vi.mock("../src/lib/toast", () => ({ showToast: (text: string, o?: { run?: () => void }) => void h.toasts.push({ text, run: o?.run }) }));

const PASS = "a long passphrase";
const rec = (path: string, content: string): FileRec => ({ path, content, base: content, baseSha: `${path}.1`, dirty: false, mtime: 1, rev: 1 });
const jpg = (s: string) => new Blob([`\u00ff\u00d8 ${s}`], { type: "image/jpeg" });
/** A picture on this device and in the vault (`far`: only in the vault). */
function picture(name: string, far = false) {
  const path = `Images/${name}.jpg`, blob = jpg(name);
  h.vault.set(path, blob);
  if (!far) h.blobs.set(path, { path, blob, size: blob.size, uploaded: true, added: 1, sha: `sha of ${path}` });
}

async function start(...files: [string, string][]) {
  h.disk = new Map(files.map(([p, c]) => [p, rec(p, c)]));
  const s = await import("../src/state/store");
  await s.init([0]);
  s.noStamps();
  const pass = await import("../src/lib/passphrase");
  await pass.savePassphrase(PASS);
  const images = await import("../src/state/images");
  images.startImages();
  await vi.waitFor(() => Promise.resolve());
  await new Promise((r) => setTimeout(r, 0));
  return { s, images, privacy: await import("../src/state/privacy"), parts: await import("../src/state/lockparts") };
}
const settled = async (parts: typeof import("../src/state/lockparts")) => { await parts.picturesDone(); for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); };
/** Text and pictures still readable on this device or in the vault's other files. */
async function readable() {
  const blobs = [...[...h.blobs.values()].map((b) => (b as BlobRec).blob), ...h.vault.values()];
  return JSON.stringify([...h.disk.values()]) + (await Promise.all(blobs.map((b) => b.text()))).join("\n");
}
beforeEach(() => { vi.resetModules(); h.meta.clear(); h.blobs.clear(); h.vault.clear(); h.log = []; h.online = true; h.hold = null; h.toasts = []; });

const ESSAY = "Writing/Essays/Rest.md", SNAP = ".hub/writing/drafts/e5f6a7b8/2026-12-16T14-30-05.md", SAID = ".hub/writing/feedback/e5f6a7b8.json";
const essay = (lock = "") => `---\n${lock}writing: essay\nid: e5f6a7b8\n---\nSECRET as it is now\n`;
const feedback = writeFeedback({ kind: "essay", title: "SECRET title", rounds: [{ at: "2026-12-16T10:00", self: { claim: 3 }, result: { mode: "reader", out: { understood: "SECRET quoted", lost: [], expected: "" } } }] });
const WRITTEN: [string, string][] = [[ESSAY, essay()], [SNAP, "\n---\nSECRET as it was\n"], [SAID, feedback], [".hub/writing/feedback/journal-2026-12-24.json", feedback]];

describe("a locked essay", () => {
  it("locks its snapshots and the coach's feedback with it, and unlocking gives them back as they were", async () => {
    const { s, privacy } = await start(...WRITTEN);
    const locked = await privacy.setPrivate(ESSAY, true);
    const codec = makeCodec(() => PASS);
    for (const p of [SNAP, SAID]) {
      expect(isPrivateFile(p, s.readFile(p)!)).toBe(true);
      const out = await codec.seal(p, s.readFile(p)!);
      expect(out).not.toContain("SECRET");
      expect(isSealedFile(p, out!)).toBe(true);
      expect(await codec.open(p, out!)).toBe(s.readFile(p));
      expect(await makeCodec(() => null).seal(p, s.readFile(p)!)).toBeNull(); // no passphrase: it stays here
      expect(s.getRecord(p)!.dirty).toBe(true); // and goes out locked
    }
    expect(readFeedback(s.readFile(SAID))!.rounds).toHaveLength(1);
    expect(s.readFile(".hub/writing/feedback/journal-2026-12-24.json")).toBe(feedback); // another page's
    await privacy.setPrivate(locked, false);
    expect(s.readFile(SNAP)).toBe("\n---\nSECRET as it was\n");
    expect(s.readFile(SAID)).toBe(feedback);
  });
  it("its snapshots compare and come back as text", async () => {
    const { s, privacy } = await start(...WRITTEN);
    const locked = await privacy.setPrivate(ESSAY, true);
    const { restoreSnapshot, snapshotsOf } = await import("../src/state/writing");
    const { splitFrontmatter } = await import("../shared/vault.ts");
    expect(snapshotsOf(splitFrontmatter(s.readFile(locked)!).fm).map((x) => x.path)).toEqual([SNAP]);
    restoreSnapshot(locked, SNAP);
    expect(splitFrontmatter(s.readFile(locked)!).body).toBe("\n---\nSECRET as it was\n");
    expect(isPrivateFile(locked, s.readFile(locked)!)).toBe(true);
  });
  it("forgetting the passphrase leaves nothing of it readable, also when it was locked before these went along", async () => {
    const { s, privacy } = await start([ESSAY, essay("private: true\n")], ...WRITTEN.slice(1, 3));
    await privacy.lockDevice();
    await s.flush();
    expect(await readable()).not.toContain("SECRET");
    expect(await privacy.enterPassphrase(PASS)).toBe(true);
    expect(s.readFile(SNAP)).toContain("SECRET as it was");
    expect(readFeedback(s.readFile(SAID))!.title).toBe("SECRET title");
  });
  it("a journal day's feedback goes with the day", async () => {
    const { s, privacy } = await start(["Journal/2026/2026-12-24.md", "A day\n"], ...WRITTEN.slice(3));
    await privacy.setPrivate("Journal/2026/2026-12-24.md", true);
    expect(isPrivateFile(WRITTEN[3][0], s.readFile(WRITTEN[3][0])!)).toBe(true);
  });
});

describe("a locked note's pictures", () => {
  const NOTE = "Notes/Trip.md", BODY = "Before\n\n![[SECRET one.jpg|A sunset|480]]\n\nand ![[Images/SECRET two.jpg]] in a line\n\n![[SECRET one.jpg]]\n";
  const embeds = (t: string) => t.match(/!\[\[[^\]]+\]\]/g)!;

  it("become locked files in their place, and pictures again when it's unlocked", async () => {
    picture("SECRET one"); picture("SECRET two");
    const { s, privacy, parts } = await start([NOTE, BODY]);
    const locked = await privacy.setPrivate(NOTE, true);
    await settled(parts);
    const now = embeds(s.readFile(locked)!), [one, two] = attachmentEmbeds(s.readFile(locked)!);
    expect(now).toEqual([`![[${one}|A sunset|480]]`, `![[${two}]]`, `![[${one}]]`]);
    expect([...h.blobs.keys()].sort()).toEqual([one, two].sort());
    expect([...h.vault.keys()].sort()).toEqual([one, two].sort());
    expect(await readable()).not.toMatch(/ SECRET (one|two)/); // a picture's bytes
    // the plain ones left the vault only once the locked ones were in it
    expect(h.log.findIndex((l) => l.startsWith("delete"))).toBeGreaterThan(Math.max(h.log.indexOf(`put ${one}`), h.log.indexOf(`put ${two}`)));
    const { openAttachment } = await import("../src/state/attachments");
    expect((await openAttachment(one)).meta).toMatchObject({ name: "A sunset.jpg", was: "Images/SECRET one.jpg" });

    const open = await privacy.setPrivate(locked, false);
    await settled(parts);
    expect(s.readFile(open)).toBe(BODY.replace("Images/", ""));
    expect([...h.vault.keys()].sort()).toEqual(["Images/SECRET one.jpg", "Images/SECRET two.jpg"]);
    expect(await h.vault.get("Images/SECRET two.jpg")!.text()).toBe(await jpg("SECRET two").text());
    expect([...h.blobs.keys()].filter(isAttachmentPath)).toEqual([]);
  });
  it("one that another page shows stays for that page", async () => {
    picture("SECRET one"); picture("SECRET two");
    const { s, privacy, parts } = await start([NOTE, BODY], ["Notes/Other.md", "![[SECRET two.jpg]]\n"]);
    const locked = await privacy.setPrivate(NOTE, true);
    await settled(parts);
    expect(embeds(s.readFile(locked)!).every((e) => e.includes("Attachments/"))).toBe(true);
    expect([...h.vault.keys()].filter((p) => !isAttachmentPath(p))).toEqual(["Images/SECRET two.jpg"]);
    expect(s.readFile("Notes/Other.md")).toBe("![[SECRET two.jpg]]\n");
    const open = await privacy.setPrivate(locked, false);
    await settled(parts);
    expect(s.readFile(open)).toBe(BODY.replace("Images/", ""));
    expect([...h.vault.keys()].sort()).toEqual(["Images/SECRET one.jpg", "Images/SECRET two.jpg"]);
  });
  it("offline: what's here is locked and leaves the vault later; what isn't is said, and has a button", async () => {
    picture("SECRET one"); picture("SECRET two", true);
    const { s, images, privacy, parts } = await start([NOTE, BODY]);
    h.online = false;
    const locked = await privacy.setPrivate(NOTE, true);
    await settled(parts);
    expect(embeds(s.readFile(locked)!)[1]).toBe("![[Images/SECRET two.jpg]]");
    expect(h.toasts.some((t) => /couldn't be downloaded/.test(t.text))).toBe(true);
    expect(h.blobs.has("Images/SECRET one.jpg")).toBe(false);
    expect(h.vault.has("Images/SECRET one.jpg")).toBe(true);
    expect(parts.leftOpen()).toEqual({ pages: [locked], pictures: 1, files: 0 });
    h.online = true;
    await parts.lockLeft();
    await settled(parts);
    await images.dropFromVault();
    expect([...h.vault.keys()].every(isAttachmentPath)).toBe(true);
    expect(parts.leftOpen()).toEqual({ pages: [], pictures: 0, files: 0 });
  });
  it("unlocked again before they're done: the note keeps its pictures, and no locked copy stays", async () => {
    picture("SECRET one"); picture("SECRET two");
    const { s, privacy, parts } = await start([NOTE, BODY]);
    const locked = await privacy.setPrivate(NOTE, true);
    const open = await privacy.setPrivate(locked, false);
    await settled(parts);
    expect(s.readFile(open)).toBe(BODY);
    expect([...h.blobs.keys(), ...h.vault.keys()].filter(isAttachmentPath)).toEqual([]);
    expect(h.vault.size).toBe(2);
  });
  it("one still on its way to the vault doesn't stay there readable", async () => {
    let go = noop;
    h.hold = new Promise((r) => { go = r; });
    const blob = jpg("SECRET one");
    h.blobs.set("Images/SECRET one.jpg", { path: "Images/SECRET one.jpg", blob, size: blob.size, uploaded: false, added: 1 });
    const { privacy, parts } = await start([NOTE, "![[SECRET one.jpg]]\n"]);
    await privacy.setPrivate(NOTE, true);
    await parts.picturesDone();
    go();
    await settled(parts);
    expect([...h.blobs.keys(), ...h.vault.keys()].filter((p) => !isAttachmentPath(p))).toEqual([]);
  });
  it("a cover in the properties, which stay readable, is left alone", async () => {
    picture("SECRET one");
    const cover = `---\nimage: "![[SECRET one.jpg]]"\n---\nText\n`;
    const { s, privacy, parts } = await start(["People/Dana.md", cover]);
    await privacy.setPrivate("People/Dana.md", true);
    await settled(parts);
    expect(s.readFile("People/Dana.md")).toContain(`![[SECRET one.jpg]]`);
    expect(h.vault.has("Images/SECRET one.jpg")).toBe(true);
    expect(parts.leftOpen().pages).toEqual([]);
  });
});

describe("a seed in a locked page", () => {
  const DAY = "Journal/2026/2026-12-20.md";
  const planted = async () => {
    const got = await start([DAY, "---\nprivate: true\n---\n- SECRET thought #seed\n"]);
    const { allSeeds } = await import("../shared/seeds.ts");
    const writing = await import("../src/state/writing");
    return { ...got, writing, seed: allSeeds(got.s.getIndex().docs.values() as never)[0] };
  };
  it("grows into a locked note", async () => {
    const { s, writing, seed } = await planted();
    const path = writing.growSeed(seed)!;
    expect(path).not.toContain("SECRET");
    expect(isPrivateFile(path, s.readFile(path)!)).toBe(true);
    expect(s.getIndex().docs.get(path)!.title).toContain("SECRET thought");
  });
  it("isn't quoted in an open entry: today's is locked first, from the toast", async () => {
    const { s, writing, seed } = await planted();
    const { journalPath, todayISO } = await import("../shared/vault.ts");
    const today = journalPath(todayISO());
    expect(writing.seedToToday(seed)).toBeUndefined();
    expect(s.readFile(today)).toBeUndefined();
    h.toasts.at(-1)!.run!();
    await vi.waitFor(() => expect(s.readFile(today)).toContain("SECRET thought"));
    expect(isPrivateFile(today, s.readFile(today)!)).toBe(true);
  });
});
