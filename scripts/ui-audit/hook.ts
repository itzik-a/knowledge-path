/* The UI audit's way into the app: added to src/main.tsx only by the audit's own build (vite.audit.ts), never in
   the app the site serves. It gives the harness `window.__audit`: load the test vault, open a sheet, set up
   Training and Finance, and say when the app is ready, so the harness drives the real app with no clicks it
   can't rely on. */
import { applyRemote, flush, getSnapshot, readFile, writeFile } from "../../src/state/store";
import { closeSheetReq, openSheet, type SheetReq } from "../../src/lib/sheets";
import { writeSetting } from "../../src/state/settings";
import { setMeta } from "../../src/state/db";
import { setTheme, type Theme } from "../../src/lib/theme";
import { hideToast } from "../../src/lib/toast";
import { TEMPLATES } from "../../src/workout/data/templates";
import { createFromTemplate, createRoutine } from "../../src/workout/state/actions";
import { getState as trainState, update as trainUpdate } from "../../src/workout/state/store";
import "../../src/finance/state/boot";
import { setUp as finSetUp, unlock as finUnlock } from "../../src/finance/state/lock";
import { editSource as finEditSource, setSettings as finSetSettings } from "../../src/finance/state/actions";
import { snapshotsOf as finSnapshotsOf } from "../../src/finance/lib/finance";
import { putMarket } from "../../src/finance/state/market";
import { getState as finState, update as finUpdate } from "../../src/finance/state/store";
import { fixtureFiles, fixtureFeed } from "./fixture";
import { attachFiles } from "../../src/state/attachments";
import { addImages } from "../../src/state/images";
import { addEpub } from "../../src/state/epubs";
import { auditEpub, auditEpubFolderZip } from "./epub";
import { addPdf } from "../../src/state/pdfs";
import { auditPdf } from "./pdf";
import { createNote } from "../../src/state/actions";
import { enterPassphrase, lockDevice, lockNotes, setPrivate, turnOffNoteLock, turnOnNoteLock, unlockByPassphrase } from "../../src/state/privacy";
import { noteLock } from "../../src/lib/notelock";
import { loadAll } from "../../src/state/db";
import { picturesDone } from "../../src/state/lockparts";
import { restoreVersion } from "../../src/state/history";
import { getPassphrase } from "../../src/lib/passphrase";
import { kindleMessage } from "../../src/state/books";
import { SECRET_NAMES, setSecret, type SecretName } from "../../src/lib/secrets";
import { setHubConfig, type HubCfg } from "../../src/state/hubsync";

type Audit = {
  ready: () => boolean;
  /** the test vault, the cached feed, settings per device; then the harness reloads */
  seed: () => Promise<void>;
  sheet: (r: SheetReq) => void;
  theme: (t: Theme) => void;
  hideToast: () => void;
  /** Training: two workouts from templates, a weekly routine followed; once */
  training: () => void;
  /** Finance: set up with the PIN 1234 (the examples), or unlock it */
  finance: () => Promise<void>;
  /** A made-up EPUB added as a book (PLAN.md §45; scripts/ui-audit/epub.ts): its page's path */
  epub: (hebrew?: boolean) => Promise<string>;
  /** A made-up PDF of eight pages added as a saved link (PLAN.md §69; scripts/ui-audit/pdf.ts): its page's path */
  pdf: (rtl?: boolean) => Promise<string>;
  /** A note with the EPUB as a zipped folder (Apple Books', as a drop on the Mac makes it, PLAN.md §46), attached as a
      locked file or dropped (which puts it in the Library and links it): the note's path */
  epubNote: (how: "attach" | "drop") => Promise<string>;
  /** How many live Finance transactions have a note with this text (the quick expense's screen). */
  financeTxns: (text: string) => number;
  /** Finance's market values: the S&P example with holdings, the pension following SPY, made-up prices */
  financeMarket: () => void;
  /** Finance's RSUs: an RSU investment "audit-rsu" with two grants around today, and a price */
  financeRsu: () => void;
  /** Finance: leave an investment out of the totals */
  financeLeaveOut: (id: string) => void;
  read: (path: string) => string | undefined;
  /** What Versions → Put this version back does */
  putBack: (path: string, text: string) => void;
  /** A saved link to a (made-up) book on rsarchive.org; what its EPUB comes to is in mocks.ts, by the number */
  rsarchive(ga: number): string;
  /** For the word drawer in reading views (PLAN.md §45): a saved article with its text, and a book chapter from rsarchive.org */
  reading: () => { article: string; chapter: string };
  /** the synced accent (none = plum) */
  accent: (a: string | undefined) => void;
  close: () => void;
  /** A note with a picture, a PDF, a text file and a spreadsheet attached (locked files); its path and the files'. */
  files: () => Promise<{ note: string; files: string[] }>;
  images: () => Promise<{ note: string; images: string[] }>;
  /** a picture no note shows any more (the note keeps one) */
  unusedImage: () => Promise<void>;
  addPicture: (note: string, w: number, h: number) => Promise<void>;
  pictureFile: (w: number, h: number, type: string) => Promise<File>;
  /** A note with two pictures, one of them 180 px wide, locked: its path. `before`: as an earlier version locked it,
      with the pictures left readable. */
  lockedPictures: (before?: boolean) => Promise<string>;
  /** Forget the passphrase on this device (locked notes and files show locked). */
  lockDevice: () => Promise<void>;
  /** The PIN lock on (PIN 482915), and the notes locked or left open. */
  pinLock: (pass: string, locked: boolean) => Promise<void>;
  /** Does the disk (IndexedDB) have this text readable? */
  onDisk: (text: string) => Promise<boolean>;
  /** Gone for this many minutes, and back. */
  away: (minutes: number) => Promise<void>;
  /** a secret on this device (src/lib/secrets.ts): they're sealed, so localStorage no longer reaches them */
  secret: (name: SecretName, value: string | null) => Promise<void>;
  /** Between screens (run.ts): no key or sign-in left by the last one, and the passphrase back if it was forgotten
   *  (all in IndexedDB, which clearing localStorage doesn't reach). True: it was, and the notes are being written. */
  fresh: (pass: string) => Promise<boolean>;
  /** the sync service's config on this device (src/state/hubsync.ts; its answers come from mocks.ts) */
  hub: (c: HubCfg | null) => Promise<void>;
  /** Books: a Kindle sync read and waiting to be brought in (Settings → Books shows its preview) */
  booksPreview: () => void;
  /** Training's first workout and routine, for their pages' routes */
  trainIds: () => { workout?: string; routine?: string };
};

const audit: Audit = {
  ready: () => getSnapshot().index.docs.size > 0,
  async seed() {
    const fixture = fixtureFiles();
    applyRemote(Object.entries(fixture).map(([path, content]) => ({ path, content })));
    await setMeta("feed", { text: JSON.stringify(fixtureFeed()) });
    await flush();
    // the settings again, after the first run's own empty settings file has been saved (it could land after the seed's)
    await new Promise((r) => setTimeout(r, 300));
    applyRemote([{ path: ".hub/settings.json", content: fixture[".hub/settings.json"] }]);
    await flush();
  },
  sheet: (r) => openSheet(r),
  booksPreview() {
    kindleMessage("done", JSON.stringify({
      items: [
        { asin: "B0AUDIT001", title: "Why We Sleep: Unlocking the Power of Sleep and Dreams", authors: ["Walker, Matthew:"], percentageRead: 23, resourceType: "EBOOK" },
        { asin: "B0AUDIT002", title: "The Overstory", authors: ["Powers, Richard:"], percentageRead: 61, resourceType: "EBOOK" },
        { asin: "B0AUDIT003", title: "Never Opened", authors: ["Some One:"], percentageRead: 0, resourceType: "EBOOK" },
        { asin: "B0AUDIT004", title: "A Sample", authors: ["Some One:"], percentageRead: 3, resourceType: "EBOOK_SAMPLE" },
      ],
      notes: [{ asin: "B0AUDIT002", items: [{ quote: "The best time to plant a tree was twenty years ago.", where: "Yellow highlight | Location: 312" }] }],
    }));
  },
  theme: (t) => setTheme(t),
  hideToast: () => hideToast(),
  training() {
    if (trainState().workouts.length) return;
    const ids = TEMPLATES.slice(0, 3).map((t) => createFromTemplate(t));
    const rid = createRoutine();
    trainUpdate((s) => {
      const r = s.routines.find((x) => x.id === rid);
      if (r) {
        r.name = "Week plan";
        r.kind = "weekly";
        r.days = [ids[0], null, ids[1], null, ids[2], null, null];
      }
      if (!s.following.includes(rid)) s.following.push(rid);
    });
  },
  async finance() {
    try { await finUnlock("1234"); } catch { await finSetUp("1234"); }
  },
  financeTxns(text) {
    return finState().txns.filter((t) => !t.deletedAt && (t.note ?? "").includes(text)).length;
  },
  financeMarket() {
    finSetSettings((x) => { x.quotesKey = "audit-key"; x.quotesKeyAt = 1; });
    finEditSource("ex-sp500", (x) => {
      x.valueBy = "holdings";
      x.holdings = [{ symbol: "VOO", qty: 42, cost: 18_500 }, { symbol: "AAPL", qty: 15, avg: 180 }, { symbol: "NOPE", qty: 3 }];
      x.cash = 312.4;
    });
    finEditSource("ex-pension", (x) => { x.valueBy = "track"; x.track = { symbol: "SPY" }; });
    const base = finSnapshotsOf(finState(), "ex-pension").at(-1)?.date ?? "2026-10-01";
    const now = Date.now();
    putMarket({
      quotes: {
        VOO: { price: 612.35, prev: 608.1, currency: "USD", time: now - 600_000, at: now, open: true },
        AAPL: { price: 345.87, prev: 346.85, currency: "USD", time: now - 600_000, at: now, open: true },
        SPY: { price: 667.2, prev: 663.9, currency: "USD", time: now - 600_000, at: now, open: true },
      },
      closes: { [`SPY@${base}`]: 641.5 },
      rates: { [base]: 3.71 },
    });
  },
  financeLeaveOut(id) {
    finEditSource(id, (x) => { x.excluded = true; });
  },
  financeRsu() {
    finSetSettings((x) => { x.quotesKey = "audit-key"; x.quotesKeyAt = 1; });
    const y = new Date().getFullYear();
    const q = (n: number) => [3, 6, 9, 12].map((mo) => ({ date: `${y + n}-${String(mo).padStart(2, "0")}-15`, shares: 125 }));
    finUpdate((d) => {
      if (d.sources.some((x) => x.id === "audit-rsu")) return;
      d.sources.push({
        id: "audit-rsu", name: "Company RSUs", kind: "rsu", currency: "USD", returnPct: 7, feeBalancePct: 0, feeDepositPct: 0, monthly: 0, raisePct: 0, color: 4, updatedAt: Date.now(),
        grants: [
          { id: "g1", symbol: "NVDA", name: "New hire", granted: `${y - 2}-01-15`, grantPrice: 120, vests: [...q(-1).map((v, i) => (i === 0 ? { ...v, sold: 50 } : v)), ...q(0), ...q(1)] },
          { id: "g2", symbol: "NVDA", name: "2026 refresh", granted: `${y}-03-01`, vests: [...q(1), ...q(2)].map((v) => ({ ...v, shares: 60 })) },
        ],
      });
    });
    const now = Date.now();
    putMarket({ quotes: { NVDA: { price: 182.4, prev: 179.9, currency: "USD", time: now - 600_000, at: now, open: true } } });
  },
  read: (path) => readFile(path),
  putBack: (path, text) => restoreVersion(path, text, Date.now() - 60_000),
  reading() {
    const walk = "Walking slowly is a skill. At first the mind runs ahead of the feet, already at the summit, already home; after an hour it settles into the rhythm of breath and step.";
    writeFile("Resources/On walking slowly.md", `---\ntype: article\nurl: https://example.org/walking-slowly\nsite: example.org\nstatus: saved\narticle: .hub/articles/On walking slowly.md\n---\n`);
    writeFile(".hub/articles/On walking slowly.md", `# On walking slowly\n\nSource: <https://example.org/walking-slowly>\n\n${walk}\n\nThe hill becomes a series of small decisions, and each one is easy.\n`);
    writeFile("Resources/Lectures on Walking.md", `---\ntype: book\nurl: https://rsarchive.org/Lectures/GA999/English/AUD1999/19990101p01.html\nsite: rsarchive.org\nstatus: saved\nbook: Books/Lectures on Walking (GA 999)\nchapters: 1\n---\n`);
    writeFile("Books/Lectures on Walking (GA 999)/01 The First Lecture.md", `---\nbook: "[[Lectures on Walking]]"\norder: 1\nsource: https://rsarchive.org/Lectures/GA999/English/AUD1999/19990101p01.html\nga: "999"\n---\n\n\\[1\\] ${walk} ^p1\n`);
    return { article: "Resources/On walking slowly.md", chapter: "Books/Lectures on Walking (GA 999)/01 The First Lecture.md" };
  },
  rsarchive(ga) {
    const path = `Resources/Riddles of Walking ${ga}.md`;
    writeFile(path, `---\ntype: book\nurl: https://rsarchive.org/Books/GA${ga}/\nsite: rsarchive.org\nauthor: Rudolf Steiner\nstatus: saved\nenrich: done\n---\n`);
    return path;
  },
  accent: (a) => writeSetting("accent", a),
  close: () => closeSheetReq(),
  async epub(hebrew) {
    return addEpub(await auditEpub(hebrew), { topics: [] });
  },
  async pdf(rtl) {
    return addPdf(auditPdf(rtl));
  },
  async epubNote(how) {
    const note = createNote({ title: how === "drop" ? "Books to read" : "A book from a friend", body: "Sent over the holidays.\n" });
    const file = await auditEpubFolderZip();
    if (how === "attach") await attachFiles(note, [file]); else await addImages(note, [file]);
    return note;
  },
  async files() {
    const note = createNote({ title: "Passport and lease", body: "Scans for the renewal. ההסכם המלא למטה.\n" });
    const c = document.createElement("canvas");
    c.width = 900; c.height = 600;
    const g = c.getContext("2d")!;
    g.fillStyle = "#E8E2D6"; g.fillRect(0, 0, 900, 600);
    g.fillStyle = "#2D5B8A"; g.fillRect(40, 40, 820, 110);
    g.fillStyle = "#FFFFFF"; g.font = "bold 54px sans-serif"; g.fillText("PASSPORT", 70, 115);
    g.fillStyle = "#B9B1A3"; g.fillRect(70, 200, 220, 280);
    g.fillStyle = "#3A3530"; g.font = "34px sans-serif";
    ["Surname: SAMPLE", "Given names: ALEX", "Expires: 2031-05-14"].forEach((t, i) => g.fillText(t, 330, 250 + i * 60));
    const png = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), "image/png"));
    const pdf = [
      "%PDF-1.4", "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj", "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj",
      "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj",
      "4 0 obj<</Length 88>>stream", "BT /F1 28 Tf 72 700 Td (Lease agreement) Tj 0 -40 Td /F1 14 Tf (A sample contract.) Tj ET", "endstream endobj",
      "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj", "trailer<</Root 1 0 R>>", "%%EOF",
    ].join("\n");
    const files = await attachFiles(note, [
      new File([png], "passport-scan.png", { type: "image/png" }),
      new File([pdf], "Lease agreement 2026.pdf", { type: "application/pdf" }),
      new File(["Account 12-345-678\nBranch 044\n\nחשבון בנק לתשלום שכר דירה\n"], "bank details.txt", { type: "text/plain" }),
      new File([new Uint8Array(48_000)], "Budget 2027.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    ]);
    return { note, files };
  },
  async pictureFile(w, h, type) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d")!;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#F2B880"); sky.addColorStop(0.55, "#E07A5F"); sky.addColorStop(1, "#3D405B");
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = "#F4F1DE"; g.beginPath(); g.arc(w * 0.68, h * 0.42, h * 0.12, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#2A2C40"; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.3, h * 0.55); g.lineTo(w * 0.55, h * 0.8); g.lineTo(w * 0.8, h * 0.6); g.lineTo(w, h * 0.75); g.lineTo(w, h); g.fill();
    const blob = await new Promise<Blob>((res) => c.toBlob((b) => res(b!), type, 0.9));
    return new File([blob], type === "image/png" ? "screenshot.png" : "IMG_0412.jpg", { type });
  },
  async addPicture(note, w, h) {
    await addImages(note, [await audit.pictureFile(w, h, "image/jpeg")], { end: true });
  },
  async unusedImage() {
    const { note } = await audit.images();
    const c = readFile(note)!;
    writeFile(note, c.replace(/!\[\[[^\]]+\.png\]\]\n?/, ""));
  },
  async images() {
    const note = createNote({ title: "Trip photos", body: "Evening at the lake. השקיעה הייתה מדהימה.\n" });
    const images = await addImages(note, [await audit.pictureFile(3200, 2000, "image/jpeg"), await audit.pictureFile(900, 600, "image/png")]);
    return { note, images };
  },
  async lockedPictures(before) {
    const { note } = await audit.images();
    const c = readFile(note)!.replace(/\.png\]\]/, ".png|180]]");
    if (before) {
      const at = `Notes/Locked ${Math.random().toString(16).slice(2, 10).padEnd(8, "0")}.md`;
      writeFile(at, c.replace(/^---\n/, '---\ntitle: "Locked last month"\nprivate: true\n'));
      return at;
    }
    writeFile(note, c);
    const at = await setPrivate(note, true);
    await picturesDone();
    return at;
  },
  lockDevice: () => lockDevice(),
  async pinLock(pass, locked) {
    if (!(await turnOnNoteLock(pass, "482915"))) throw new Error("the audit's passphrase isn't this device's");
    if (locked) await lockNotes();
  },
  onDisk: async (text) => { await flush(); return JSON.stringify(await loadAll()).includes(text); },
  async away(minutes) {
    const now = Date.now;
    const seen = (s: string) => { Object.defineProperty(document, "visibilityState", { value: s, configurable: true }); document.dispatchEvent(new Event("visibilitychange")); };
    seen("hidden");
    Date.now = () => now() + minutes * 60_000;
    seen("visible");
    Date.now = now;
    delete (document as unknown as { visibilityState?: string }).visibilityState;
    await new Promise((r) => setTimeout(r, 400));
  },
  secret: (name, value) => setSecret(name, value),
  async fresh(pass) {
    const pin = noteLock();
    if (pin !== "off") { // whatever a screen did with the PIN: the passphrase opens them, and with a new PIN the lock goes
      if (pin === "locked" && !(await unlockByPassphrase(pass))) throw new Error("the audit's passphrase didn't open the locked notes again");
      await turnOnNoteLock(pass, "482915");
      await turnOffNoteLock("482915");
    }
    for (const n of SECRET_NAMES) await setSecret(n, null);
    if (getPassphrase()) return pin !== "off";
    if (!(await enterPassphrase(pass))) throw new Error("the audit's passphrase didn't open the vault again");
    return true;
  },
  hub: (c) => setHubConfig(c),
  trainIds: () => {
    const s = trainState();
    return { workout: s.workouts.find((w) => !w.deletedAt)?.id, routine: s.routines.find((r) => !r.deletedAt)?.id };
  },
};

(window as unknown as { __audit: Audit }).__audit = audit;
