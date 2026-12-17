/* "Vault & settings": the pages in three groups (with what each is set to now), each its own page with a way back.
   Connections: the vault (sync, locked notes, filling in saved links), Claude (this device's key, the models), Voices,
   Reminders, Books (Apple Books and Kindle), the Mac app. The app: Appearance & notes (theme, accent, checklists), Home, Search & launcher. Other:
   Import, backup & more (saving from other apps, backup, shortcuts, clearing this device).
   `openSheet({ kind: "data", section })` opens a page straight away; older section names are mapped in SECTION_PAGE. */
import { ImagesSection } from "./Images";
import { ClaudeSection } from "./ClaudeKey";
import { GoogleVoicesSection } from "./GoogleVoices";
import { useGoogleChars, useGoogleKey, useGoogleOn } from "../lib/cloudTts";
import { RemindersSection } from "./Reminders";
import { usePushConfig } from "../lib/push";
import { confirmAsk } from "../lib/confirm";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTheme } from "../lib/theme";
import { ACCENTS, useAccent } from "../state/appearance";
import { useClaudeKey, useSpentHere } from "../lib/claude";
import { ago } from "../lib/dates";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { removeSuggestions, suggestionCount } from "../state/actions";
import { clearAll } from "../state/db";
import { allRecords, readFile, useIndex, useVault, writeFiles } from "../state/store";
import { DEFAULT_REPO, TOKEN_URL, checkRepo, connect, disconnect, getConfig, syncNow, useSyncStatus, type RepoCheck, type SyncStatus } from "../state/sync";
import { IconBook, IconCloud, IconCloudOff, IconListen, IconBack, IconBell, IconDownload, IconExternal, IconGrip, IconHome, IconLaptop, IconNext, IconRefresh, IconSearch, IconSliders, IconSpark } from "./Icons";
import { MacSection } from "./MacSettings";
import { BooksSection } from "./BooksSync";
import { useBooksLocal } from "../state/books";
import { inMacApp } from "../lib/native";
import { AccentPicker, THEMES, ThemePicker } from "./ThemePicker";
import { homeCards, resetHome, setHomeOrder, setHomeCardShown, setSinkChecked, useHomeLayout, useSinkChecked, useWebSearch } from "../state/settings";
import { SearchSection } from "./SearchSettings";
import { PrivateForm } from "./PrivateNotes";
import { How, Sheet, Switch, closeSheet } from "./ui";
import { useFeed } from "../state/feed";
import { secretsWhere } from "../lib/secrets";
import { CaptureShortcutSteps, ServiceConnected, SyncServiceSection } from "./SyncService";
import { hubActive, useHubConfig } from "../state/hubsync";

const dotClass = (s: SyncStatus) => (s.kind === "ok" ? "ok" : s.kind === "busy" ? "busy" : s.kind === "pending" ? "pending" : s.kind === "error" ? "err" : "");

export function DataPill({ onOpen }: { onOpen: () => void }) {
  const s = useSyncStatus();
  const cls = dotClass(s);
  // Bear's cloud: quiet while all is well, a dot while busy or waiting, crossed out when off or offline (red when it failed)
  return (
    <button type="button" className={`sync-cloud ${cls || "off"}`} onClick={onOpen} aria-label={`Sync: ${s.text}. Open vault and settings`} title={s.text}>
      {cls === "err" || !cls ? <IconCloudOff /> : <IconCloud />}
      {(cls === "busy" || cls === "pending") && <span className={`dot ${cls}`} />}
      <span role="status" className="visually-hidden">{s.text}</span>
    </button>
  );
}

type Page = "vault" | "claude" | "voices" | "reminders" | "books" | "mac" | "appearance" | "home" | "search" | "more";
type PageInfo = { id: Page; label: string; icon: (p: { width?: number; height?: number }) => ReactNode };
const GROUPS: { title: string; pages: PageInfo[] }[] = [
  { title: "Connections", pages: [
    { id: "vault", label: "Vault & sync", icon: IconRefresh },
    { id: "claude", label: "Claude", icon: IconSpark },
    { id: "voices", label: "Voices", icon: IconListen },
    { id: "reminders", label: "Reminders", icon: IconBell },
    { id: "books", label: "Books", icon: IconBook },
    // only inside the Mac app (src-tauri/)
    ...(inMacApp() ? [{ id: "mac" as const, label: "Mac app", icon: IconLaptop }] : []),
  ] },
  { title: "The app", pages: [
    { id: "appearance", label: "Appearance & notes", icon: IconSliders },
    { id: "home", label: "Home", icon: IconHome },
    { id: "search", label: "Search & launcher", icon: IconSearch },
  ] },
  { title: "Other", pages: [
    { id: "more", label: "Import, backup & more", icon: IconDownload },
  ] },
];
const PAGES = GROUPS.flatMap((g) => g.pages);
// older section names that open a page
const SECTION_PAGE: Record<string, Page> = {
  sync: "vault", priv: "vault", private: "vault", en: "vault", theme: "appearance", notes: "appearance",
  cap: "more", capture: "more", push: "reminders",
};

export function DataSheet({ onClose, section }: { onClose: () => void; section?: string }) {
  const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 10_000); return () => clearInterval(iv); }, []);
  const start = section ? (PAGES.find((x) => x.id === section)?.id ?? SECTION_PAGE[section]) : undefined;
  const [page, setPage] = useState<Page | null>(start ?? null);
  const box = useRef<HTMLDivElement>(null);
  const go = (p: Page | null) => {
    setPage(p);
    box.current?.closest("dialog")?.scrollTo({ top: 0 });
  };
  const info = PAGES.find((x) => x.id === page);
  return (
    <Sheet title={info?.label ?? "Vault & settings"} onClose={onClose}>
      <div ref={box} className={page ? "settings-page" : "settings-menu"}>
        {!page ? <SettingsMenu onPick={go} /> : (
          <>
            <button type="button" className="text-btn settings-back" onClick={() => go(null)}><IconBack width={16} height={16} /> All settings</button>
            {page === "vault" && <>
              <SyncSection />
              <SyncServiceSection />
              <section className="dlg-section" aria-labelledby="priv-title">
                <h3 id="priv-title">Locked notes</h3>
                <PrivateForm />
              </section>
              <ImagesSection />
              <EnricherSection />
            </>}
            {page === "claude" && <ClaudeSection />}
            {page === "voices" && <GoogleVoicesSection />}
            {page === "reminders" && <RemindersSection />}
            {page === "books" && <BooksSection />}
            {page === "appearance" && <>
              <section className="dlg-section" aria-labelledby="theme-title">
                <h3 id="theme-title">Appearance</h3>
                <ThemePicker />
                <p className="muted small">System follows this device's light or dark setting; Sepia is warm paper, easy on the eyes at night. Each device keeps its own choice.</p>
                <AccentPicker />
                <p className="muted small">The accent colour is the same on every device. The font, text size, line spacing and page width are in the <b>Aa</b> button, beside search.</p>
              </section>
              <ChecklistsSection />
            </>}
            {page === "home" && <HomeSection />}
            {page === "search" && <SearchSection />}
            {page === "mac" && <MacSection />}
            {page === "more" && <><CaptureSection /><MoreSection /></>}
          </>
        )}
      </div>
    </Sheet>
  );
}

const usd = (n: number) => (n > 0 && n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`);

/** The first page: each group of settings with what it's set to now. */
function SettingsMenu({ onPick }: { onPick: (p: Page) => void }) {
  const sync = useSyncStatus();
  const key = useClaudeKey();
  const spent = useSpentHere();
  const theme = useTheme();
  const accent = useAccent();
  const ix = useIndex();
  const cards = useMemo(() => homeCards(ix), [ix]);
  const { order, hidden } = useHomeLayout(cards);
  const sink = useSinkChecked();
  const push = usePushConfig();
  const web = useWebSearch();
  const gKey = useGoogleKey();
  const gOn = useGoogleOn();
  const gChars = useGoogleChars();
  const shown = order.filter((id) => !hidden.includes(id)).length;
  const booksLast = useBooksLocal().last ?? {};
  const books = [booksLast["apple-books"] && "Apple Books", booksLast.kindle && "Kindle"].filter((x): x is string => !!x);
  const cfg = getConfig();
  const hubCfg = useHubConfig();
  const repo = cfg ? `${cfg.owner}/${cfg.repo}` : undefined;
  const sub: Record<Page, string> = {
    vault: hubCfg?.active ? `${sync.text} · sync service` : repo ? `${sync.text} · ${repo}` : "Not connected: notes stay on this device",
    claude: key ? `Key on this device · ${usd(spent)} this month` : "No key on this device",
    voices: !gKey ? "This device's own voices" : gOn ? `Google voices on · ${gChars.toLocaleString()} characters this month` : "Google voices off: this device's own",
    reminders: !push ? "Not set up on this device" : push.device ? `On here · ${push.name ?? "this device"}` : "Off on this device",
    appearance: `${THEMES.find((t) => t.id === theme)?.label ?? "System"} · ${ACCENTS.find((a) => a.id === accent)?.name ?? "Plum"} · ticked items ${sink ? "sink" : "stay"}`,
    home: `${shown} of ${order.length} cards shown`,
    search: `Web search with ${web.name} · word languages`,
    books: books.length ? `Synced: ${books.join(", ")}` : "Apple Books and Kindle",
    mac: "The launcher's shortcut, open at login",
    more: "Save from other apps, backup, shortcuts",
  };
  return (
    <>
      {GROUPS.map((g) => (
        <section key={g.title} className="settings-group" aria-label={g.title}>
          <h3 className="settings-group-title">{g.title}</h3>
          <ul className="settings-list">
            {g.pages.map((x) => (
              <li key={x.id}>
                <button type="button" className="settings-row" onClick={() => onPick(x.id)}>
                  <span className="settings-icon"><x.icon width={20} height={20} /></span>
                  <span className="grow"><b>{x.label}</b><span className="muted small">{sub[x.id]}</span></span>
                  <IconNext className="chev" width={18} height={18} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/* Settings for every device (synced in .hub/settings.json, src/state/settings.ts). */
function ChecklistsSection() {
  const sink = useSinkChecked();
  return (
    <section className="dlg-section" aria-labelledby="notes-title">
      <h3 id="notes-title">Checklists</h3>
      <label className="switch-row"><Switch on={sink} onChange={setSinkChecked} label="Move ticked items to the bottom" /> Move ticked items to the bottom</label>
      <p className="muted small">Like Apple Notes, in notes, journal entries and topic pages (study paths keep their order). The same on every device.</p>
    </section>
  );
}

/** Home's cards: a switch each, dragged by the handle into order (pointer events, so it works with a finger, the Pencil
   and the mouse; ↑ ↓ on a focused handle move it too). The list reorders as the card passes its neighbours' middles. */
function HomeSection() {
  const ix = useIndex();
  const cards = useMemo(() => homeCards(ix), [ix]);
  const { order, hidden } = useHomeLayout(cards);
  const name = (id: string) => cards.find((c) => c.id === id)?.name ?? id;
  const changed = order.join() !== cards.map((c) => c.id).join() || hidden.length > 0;
  const [drag, setDrag] = useState<{ id: string; list: string[]; startY: number; dy: number } | null>(null);
  const rows = useRef(new Map<string, HTMLLIElement>());
  const list = drag?.list ?? order;

  function onDown(e: PointerEvent<HTMLButtonElement>, id: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ id, list: order, startY: e.clientY, dy: 0 });
  }
  function onMove(e: PointerEvent<HTMLButtonElement>) {
    if (!drag) return;
    let { list: l, startY } = drag;
    const i = l.indexOf(drag.id);
    const me = rows.current.get(drag.id)?.getBoundingClientRect();
    const midOf = (id: string | undefined) => { const r = id ? rows.current.get(id)?.getBoundingClientRect() : undefined; return r && { mid: r.top + r.height / 2, h: r.height }; };
    if (me) {
      // the card's middle where the pointer has it now (its rect includes the old offset)
      const mid = me.top - drag.dy + me.height / 2 + (e.clientY - startY);
      const next = midOf(l[i + 1]), prev = midOf(l[i - 1]);
      const to = next && mid > next.mid ? { j: i + 1, by: next.h } : prev && mid < prev.mid ? { j: i - 1, by: -prev.h } : null;
      if (to) {
        l = [...l]; [l[i], l[to.j]] = [l[to.j], l[i]];
        startY += to.by; // its slot moved by the neighbour's height
      }
    }
    setDrag({ ...drag, list: l, startY, dy: e.clientY - startY });
  }
  function onUp() {
    if (drag && drag.list.join() !== order.join()) setHomeOrder(drag.list, cards);
    setDrag(null);
  }
  function onKey(e: KeyboardEvent<HTMLButtonElement>, id: string) {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    const i = order.indexOf(id), j = i + by;
    if (!by || j < 0 || j >= order.length) return;
    e.preventDefault();
    const l = [...order]; [l[i], l[j]] = [l[j], l[i]];
    setHomeOrder(l, cards);
  }

  return (
    <section className="dlg-section" aria-labelledby="home-title">
      <h3 id="home-title">Home</h3>
      <p className="muted small">Which cards Home shows; drag them by the handle into order. A habit gets its own card from its Edit sheet. A card with nothing in it stays away anyway. The same on every device.</p>
      <ul className={`home-cards${drag ? " dragging" : ""}`}>
        {list.map((id) => {
          const shown = !hidden.includes(id);
          const me = drag?.id === id;
          return (
            <li key={id} ref={(el) => { if (el) rows.current.set(id, el); else rows.current.delete(id); }}
              className={[shown ? "" : "off", me ? "lifted" : ""].join(" ").trim() || undefined}
              style={me ? { transform: `translateY(${drag.dy}px)` } : undefined}>
              <Switch on={shown} onChange={(on) => setHomeCardShown(id, on, cards)} label={`Show ${name(id)}`} />
              <span className="grow">{name(id)}</span>
              <button type="button" className="icon-btn grip" aria-label={`Reorder ${name(id)} (drag, or use the arrow keys)`}
                onPointerDown={(e) => onDown(e, id)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
                onKeyDown={(e) => onKey(e, id)}><IconGrip /></button>
            </li>
          );
        })}
      </ul>
      {changed && <button type="button" className="text-btn" onClick={() => resetHome(cards)}>Back to the default</button>}
    </section>
  );
}

function SyncSection() {
  const s = useSyncStatus();
  const hub = useHubConfig();
  return (
    <section className="dlg-section" aria-labelledby="sync-title">
      <h3 id="sync-title">Your vault</h3>
      {hub?.active ? <ServiceConnected /> : s.kind === "off" ? <Connect /> : <Connected />}
      <p className="small muted">{secretsWhere() === "keychain"
        ? "In the Mac app, your tokens and keys and your passphrase are kept in the macOS Keychain (not as readable text)."
        : secretsWhere() === "sealed"
          ? "On this device the vault token, your Claude and Google keys and your passphrase are kept sealed with a key that never leaves this browser (not as readable text)."
          : "This browser can't keep keys in its storage, so the vault token and keys are kept here as readable text."}</p>
    </section>
  );
}

function Connect() {
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState(DEFAULT_REPO);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [publicRepo, setPublicRepo] = useState<RepoCheck | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!token.trim()) return;
    setBusy(true); setErr("");
    try {
      const r = await checkRepo(token, repo);
      if (!r.isPrivate) { setPublicRepo(r); return; }
      await connect(r.cfg);
      setToken("");
    } catch (x) { setErr((x as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <>
      <p className="muted small">
        Everything is saved on this device. Connect each of your devices to your vault, a private GitHub repo of Markdown files, to
        have everything everywhere. The same files open in Obsidian.
      </p>
      <ol className="steps">
        <li>
          <b>Create a token for the vault</b>
          <span className="muted small">
            On the form: <i>Repository access</i> → <i>Only select repositories</i> → <code>knowledge-vault</code>. Under <i>Permissions</i>,
            set <i>Contents</i> to <i>Read and write</i>. Choose an expiration, press <i>Generate token</i>, and copy it.
          </span>
          <a className="link" href={TOKEN_URL} target="_blank" rel="noopener">Open GitHub token page <IconExternal /></a>
        </li>
        <li>
          <b>Paste it here</b>
          <form className="form-grid" onSubmit={submit}>
            <input className="text-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="github_pat_…" aria-label="GitHub token"
              value={token} onChange={(e) => { setToken(e.target.value); setPublicRepo(null); }} />
            <input className="text-input" autoComplete="off" autoCapitalize="off" spellCheck={false} aria-label="Vault repo (owner/name)" value={repo}
              onChange={(e) => { setRepo(e.target.value); setPublicRepo(null); }} />
            {publicRepo ? (
              <div className="sub-form form-grid">
                <p className="small"><b>{publicRepo.cfg.owner}/{publicRepo.cfg.repo} is public:</b> anyone could read your notes and journal. Make it private on GitHub first (Settings → Danger zone → Change visibility).</p>
                <button type="button" className="btn ghost danger" onClick={() => { void connect(publicRepo.cfg); setPublicRepo(null); }}>Connect anyway</button>
              </div>
            ) : (
              <button className="btn primary" type="submit" disabled={busy || !token.trim()}>{busy ? "Checking…" : "Connect"}</button>
            )}
          </form>
          {err && <p className="form-error" role="alert">{err}</p>}
        </li>
      </ol>
      <p className="muted small">The token stays on this device and can only read and write that one repo.</p>
    </>
  );
}

function Connected() {
  const s = useSyncStatus();
  const cfg = getConfig();
  return (
    <>
      <div className="sync-state">
        <span className={`dot ${dotClass(s)}`} />
        <div>
          <b>{s.text}</b>
          <span className="muted small">Last saved to the vault {s.last ? ago(s.last) : "not yet"} · <a href={`https://github.com/${cfg?.owner}/${cfg?.repo}`} target="_blank" rel="noopener">{cfg?.owner}/{cfg?.repo}</a></span>
        </div>
      </div>
      {s.detail && s.kind !== "ok" && s.kind !== "busy" && <p className="small">{s.detail}</p>}
      <p className="muted small">Changes are kept on this device as you make them. They go to the vault on ⌘S, when you leave the app or switch to another one, on Done, and at the latest 10 minutes after the first one. Asking Claude or saving a link sends it at once. ⌘⇧S (or Sync now) brings in what changed in the vault.</p>
      <div className="dlg-actions">
        <button type="button" className="btn primary" disabled={s.kind === "busy"} onClick={() => void syncNow(true)}>Sync now</button>
        <button type="button" className="btn ghost danger" onClick={async () => { if (await confirmAsk({ title: "Disconnect this device?", body: "It stops syncing. Everything stays here and in the vault.", ok: "Disconnect" })) void disconnect(); }}>
          Disconnect this device
        </button>
      </div>
    </>
  );
}

interface EnrichStatus { at?: string; enriched?: number; failed?: number; error?: string }

function EnricherSection() {
  useVault();
  const raw = readFile(".hub/status.json");
  let st: EnrichStatus | null = null;
  try { st = raw ? (JSON.parse(raw) as EnrichStatus) : null; } catch { st = null; }
  const cfg = getConfig();
  return (
    <section className="dlg-section" aria-labelledby="en-title">
      <h3 id="en-title">Filling in saved links</h3>
      {hubActive() ? <>
        <p className="muted small">The app fills in each new link's title, author, image and text itself, on whichever device is open, reading the page through your sync service. Books from rsarchive.org are fetched the same way, and the feed runs on this device when you tap Run now.</p>
        <How>
          <p>A browser can't read other sites, so the sync service fetches the page for a signed-in device and passes it on: it sees the address and the page, and keeps nothing. Nothing here asks Claude: for a summary and the topics a link fits, tap Summarise on the link.</p>
        </How>
      </> : <>
        <p className="muted small">A GitHub Action in the vault fills in each new link's title, author, image and text after a sync.</p>
        <How>
          <p>A browser can't read other sites, so the Action fetches them. It never asks Claude: for a summary and the topics a link fits, tap Summarise on the link, which asks Claude from this device with its own key.</p>
        </How>
      </>}
      {st ? (
        <p className="small">
          Links: last run {st.at ? ago(Date.parse(st.at)) : "—"}{st.enriched ? ` · filled in ${st.enriched}` : ""}{st.failed ? ` · ${st.failed} couldn't be read` : ""}
          {st.error && <><br /><span className="form-error">{st.error}</span></>}
        </p>
      ) : (
        <p className="muted small">Links: it hasn't run yet{cfg || hubActive() ? "" : " (connect the vault first)"}.</p>
      )}
      <FeedUsage />
      <div className="btn-row">
        <a className="btn ghost sm" href="#inbox/feed/settings" onClick={(e) => closeSheet(e.currentTarget)}>Feed settings</a>
        {cfg && <a className="btn ghost sm" href={`https://github.com/${cfg.owner}/${cfg.repo}/actions`} target="_blank" rel="noopener">Its runs on GitHub <IconExternal /></a>}
      </div>
    </section>
  );
}

/** The feed's collector beside the link filling: when it last ran (it reads the sources on Run now, no Claude). */
function FeedUsage() {
  const { feed } = useFeed();
  const last = feed?.runs[0];
  return (
    <p className="small">
      Feed: {last ? <>last run {ago(last.at)}{last.added ? ` · ${last.added} new` : ""}</> : "it hasn't run yet"}
    </p>
  );
}

function CaptureSection() {
  const app = `${location.origin}${location.pathname}`;
  const bookmarklet = `javascript:(()=>{const s=String(getSelection());window.open('${app}#capture?url='+encodeURIComponent(location.href)+'&title='+encodeURIComponent(document.title)+(s?'&text='+encodeURIComponent(s):''),'kp','width=480,height=760')})()`;
  const cfg = getConfig();
  const [show, setShow] = useState(false);
  return (
    <section className="dlg-section" aria-labelledby="cap-title">
      <h3 id="cap-title">Save from other apps</h3>
      {inMacApp() && <p className="small"><b>Mac app:</b> quick capture opens over any app with its shortcut (<button type="button" className="text-btn" onClick={() => openSheet({ kind: "data", section: "mac" })}>Mac app settings</button>), or from the menu bar icon.</p>}
      <p className="small"><b>Mac:</b> drag this to the bookmarks bar, then click it on any page (select text first to save a quote with it):</p>
      {/* eslint-disable-next-line no-script-url */}
      <a className="btn ghost bookmarklet" href={bookmarklet} onClick={(e) => { e.preventDefault(); showToast("Drag it to the bookmarks bar"); }}>＋ Knowledge Hub</a>
      <p className="small"><b>iPhone:</b> a Shortcut in the Share sheet that saves the link straight into the vault.</p>
      <button type="button" className="text-btn" onClick={() => setShow((x) => !x)}>{show ? "Hide the steps" : "Show how to make it"}</button>
      {show && hubActive() && <CaptureShortcutSteps />}
      {show && !hubActive() && (
        <ol className="steps small">
          <li>In <b>Shortcuts</b>, make a new shortcut. Tap ⓘ → <i>Show in Share Sheet</i>; set it to receive <i>URLs</i> and <i>Safari web pages</i>.</li>
          <li>Add <b>Text</b> with exactly:<pre className="code">{`---\nurl: "Shortcut Input"\nstatus: saved\nadded: "Current Date"\nenrich: pending\nprovisional: true\n---\n`}</pre>
            Replace <i>Shortcut Input</i> and <i>Current Date</i> with the variables (date format <code>yyyy-MM-dd</code>), keeping the quotes.</li>
          <li>Add <b>Base64 Encode</b> (of the Text).</li>
          <li>Add <b>Get Contents of URL</b>: <code>https://api.github.com/repos/{cfg ? `${cfg.owner}/${cfg.repo}` : DEFAULT_REPO}/contents/Resources/Saved-[Current Date].md</code> (date format <code>yyyyMMdd-HHmmss</code>, so the name has no spaces). Method <i>PUT</i>; header <code>Authorization</code> = <code>Bearer</code> + your vault token; JSON body: <code>message</code> = <i>Save a link</i>, <code>content</code> = <i>Base64 Encoded</i>.</li>
          <li>Add <b>Show Notification</b>: <i>Saved</i>. Shared links land in the Inbox; the title and the rest arrive within a minute or two.</li>
        </ol>
      )}
      <p className="muted small">In the app, the + button (or <kbd>N</kbd> on the Mac) adds a link or a note, and <kbd>⌘</kbd><kbd>K</kbd> searches.</p>
    </section>
  );
}

function MoreSection() {
  useVault();
  const n = suggestionCount();
  const file = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");

  function exportAll() {
    const files = Object.fromEntries(allRecords().filter((r) => !r.deleted).map((r) => [r.path, r.content]));
    const blob = new Blob([JSON.stringify({ app: "knowledge-path", exportedAt: new Date().toISOString(), files }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `knowledge-path-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setNote("Backup downloaded.");
  }
  async function importFile(f?: File) {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text()) as { files?: Record<string, string> };
      if (!j.files || typeof j.files !== "object") throw new Error("That isn't a Knowledge Hub backup.");
      const add = Object.entries(j.files).filter(([p, c]) => typeof c === "string" && readFile(p) == null).map(([path, content]) => ({ path, content }));
      const differ = Object.entries(j.files).filter(([p, c]) => readFile(p) != null && readFile(p) !== c).length;
      if (!(await confirmAsk({ title: `Add ${add.length} files from the backup?`, body: differ ? `${differ} files that are here with other text are left as they are.` : undefined, ok: "Add", danger: false }))) return;
      writeFiles(add);
      setNote(`Added ${add.length} files.`);
    } catch (x) { setNote((x as Error).message); }
    finally { if (file.current) file.current.value = ""; }
  }

  return (
    <section className="dlg-section" aria-labelledby="more-title">
      <h3 id="more-title">Backup and more</h3>
      <button type="button" className="text-btn" onClick={() => openSheet({ kind: "shortcuts" })}>Keyboard shortcuts, slash commands and what to type in Search</button>
      {n > 0 && (
        <div className="row-between">
          <span className="small">{n} starter suggestions you haven't touched</span>
          <button type="button" className="btn ghost sm" onClick={() => void removeSuggestions()}>Delete them</button>
        </div>
      )}
      <p className="muted small">A backup is one JSON file with every note, for Files or iCloud Drive. The vault on GitHub already keeps every version.</p>
      <div className="dlg-actions row">
        <button type="button" className="btn" onClick={exportAll}>Export backup</button>
        <button type="button" className="btn ghost" onClick={() => file.current?.click()}>Import backup</button>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => void importFile(e.target.files?.[0])} />
      </div>
      {note && <p className="small" role="status">{note}</p>}
      <button type="button" className="text-btn danger-text" onClick={async () => {
        const dirty = allRecords().filter((r) => r.dirty).length;
        if (!(await confirmAsk({ title: "Clear this device and start over?", body: dirty ? `${dirty} changes haven't reached the vault yet and would be lost.` : "The vault on GitHub isn't touched.", ok: "Clear" }))) return;
        await clearAll();
        await disconnect();
        location.reload();
      }}>Clear this device</button>
    </section>
  );
}
