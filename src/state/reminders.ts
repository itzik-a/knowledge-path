/* Keeping the push Worker's schedule current (PLAN.md §17). This device works out every signed-up device's reminders
   from the vault (shared/reminders.ts: each device's kinds; cook and session timers only for itself), compares them
   with what the Worker holds (by id and a keyed hash of the plain text, so the Worker learns neither), seals what's
   new or changed for each device (shared/webpush.ts) and sends the difference. It runs once the first sync of the
   session is done (so a stale copy of the vault never overwrites a fresh schedule), after syncs that brought
   changes, a few seconds after a local change, when a timer starts or stops, and when the app comes back.
   Whichever device ran last wins; after a sync they all hold the same vault, so they agree. */
import { useSyncExternalStore } from "react";
import { contentOf, refPrefix, remindersFor, type NoteIn, type Reminder, type ReminderInput } from "../../shared/reminders.ts";
import type { Doc } from "../../shared/index.ts";
import { isLockedName } from "../../shared/private.ts";
import { alertsOf, bookingKind, kindOfIcon, shortDay } from "../../shared/trips.ts";
import { b64url } from "../../shared/webpush.ts";
import { docHref } from "../lib/route";
import { getTimers, subscribeTimers } from "../lib/timers";
import {
  appUrl, changeReminders, checkSignUp, getPushConfig, listDevices, listenForTaps, listReminders, PushError, sealFor,
  type ReminderOut, type WorkerDevice,
} from "../lib/push";
import { getSit, subscribeSit } from "./sit";
import { getIndex, onLocalChange } from "./store";
import { onSynced, vaultConnected, whenIdle } from "./sync";

// ── keyed hashes: ids and content the Worker can't read back ──

const enc = new TextEncoder();
let hmac: { secret: string; key: Promise<CryptoKey> } | null = null;
function hmacKey(secret: string) {
  if (hmac?.secret !== secret) hmac = { secret, key: crypto.subtle.importKey("raw", enc.encode(`knowledge-path reminders\0${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]) };
  return hmac.key;
}
async function keyed(secret: string, s: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(s)))).slice(0, 22);
}
/** The Worker's id for a reminder: its kind's letter, then a keyed hash ("t." marks a timer). */
const idOf = async (secret: string, ref: string) => `${refPrefix(ref)}.${await keyed(secret, `id\0${ref}`)}`;

// ── what goes in ──────────────────────────────────────────────

/** The vault and this device's timers, as the schedule needs them. */
export function reminderInput(now = Date.now()): ReminderInput {
  const ix = getIndex();
  const habits = [...ix.docs.values()].filter((d) => d.kind === "habit" && d.habit).map((d) => ({ path: d.path, title: d.title, habit: d.habit!, log: d.log ?? [] }));
  const timers = getTimers().filter((t) => t.ends != null && !t.rang).map((t) => ({ id: t.id, label: t.label, path: t.path, ends: t.ends! }));
  const s = getSit();
  const sit = s && s.paused == null && s.doneAt == null && s.total > 0
    ? { path: s.path, title: s.title, started: s.started, ends: s.started + s.pausedMs + s.settle + s.total, minutes: Math.round(s.total / 60_000) }
    : undefined;
  const notes = [...ix.docs.values()].flatMap((d) => [...(noteIn(d) ? [noteIn(d)!] : []), ...bookingAlertsIn(d)]);
  return { now, habits, notes, timers, sit, href: docHref };
}

/** A locked page's name for a notification: its file name when that says something, never the title in its properties
    (encrypted in the vault). Only what every device can read, with the passphrase or without, so all of them work out
    the same text and none puts a locked title on a lock screen. */
const lockedTitle = (d: Doc, neutral: string) => (isLockedName(d.name) ? neutral : d.name);

/** How a page's reminder reads: its title and first line; a locked note "A locked note", without a line. */
export function noteIn(d: Doc): NoteIn | undefined {
  if (!d.remind) return undefined;
  const title = d.kind === "journal" && d.date ? `Journal · ${d.date}` : d.private ? lockedTitle(d, "A locked note") : d.title;
  const line = d.private ? "" : d.excerpt.split("\n")[0].trim();
  const body = line && line !== title ? (line.length > 140 ? `${line.slice(0, 139)}…` : line) : undefined;
  return { path: d.path, title: title || "A note", ...(body ? { body } : {}), remind: d.remind };
}

/** A trip's booking reminders (`alerts:` in its frontmatter, which a locked trip keeps readable): "✈️ Flight · Lisbon",
    "Thu 24 Dec 06:10". Only what the frontmatter says, so every device works out the same text. */
export function bookingAlertsIn(d: Doc): NoteIn[] {
  if (d.kind !== "trip") return [];
  const trip = d.private ? lockedTitle(d, "a locked trip") : d.title;
  return alertsOf(d.fm).map((a) => ({
    path: d.path, id: `${d.path}#${a.icon}${a.start}`,
    title: `${a.icon} ${bookingKind(kindOfIcon(a.icon)).label} · ${trip}`,
    body: `${shortDay(a.start.slice(0, 10))}${a.start.length > 10 ? ` ${a.start.slice(11)}` : ""}`,
    remind: { at: a.at },
  }));
}

// ── state for the settings page ───────────────────────────────

export type Mine = Reminder & { id: string };
export interface ReminderState {
  busy: boolean;
  /** when the Worker last agreed with this device's list */
  last?: number;
  error?: string;
  /** this device's own reminders as worked out here (titles for Coming up) */
  mine: Mine[];
  devices?: WorkerDevice[];
  /** the subscription needs a tap to come back (permission, or iOS refused without one) */
  needsTap?: boolean;
}
let state: ReminderState = { busy: false, mine: [] };
const ls = new Set<() => void>();
function setState(p: Partial<ReminderState>) { state = { ...state, ...p }; ls.forEach((l) => l()); }
export const useReminderState = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => state);

// ── the sync ──────────────────────────────────────────────────

let running: Promise<void> | null = null;
let again = false;
let devicesAt = 0;
/** what the Worker was last brought to: "id|device:hash", so an unchanged schedule costs no request */
let lastSig = "";

/** Bring the Worker's schedule in line with this device's view. `fresh`: read the devices list again. */
export function syncReminders(opts: { fresh?: boolean } = {}): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    let c = getPushConfig();
    if (!c?.device) {
      // off here: still list the other devices for the settings page
      const devices = c ? await listDevices(c).catch(() => undefined) : undefined;
      setState({ mine: [], devices, error: undefined });
      return;
    }
    setState({ busy: true });
    try {
      const now = Date.now();
      let devices = state.devices && !opts.fresh && now - devicesAt < 30 * 60_000 ? state.devices : await listDevices(c);
      const signed = await checkSignUp(devices);
      if (signed === "signed-up") { c = getPushConfig()!; devices = await listDevices(c); lastSig = ""; }
      devicesAt = Date.now();
      setState({ devices, needsTap: signed === "needs-tap" });
      if (signed === "needs-tap" || !c.device) return;
      const self = c.device;

      const input = reminderInput(now);
      const want = new Map<string, { r: Reminder; id: string; hash: string; d: WorkerDevice }>();
      const mine: Mine[] = [];
      for (const d of devices) {
        for (const r of remindersFor(input, d.kinds, d.id === self)) {
          const id = await idOf(c.key, r.ref);
          want.set(`${id}|${d.id}`, { r, id, hash: await keyed(c.key, `c\0${contentOf(r, d.id)}`), d });
          if (d.id === self) mine.push({ ...r, id });
        }
      }
      setState({ mine });
      const sig = [...want].map(([k, w]) => `${k}:${w.hash}`).join(",");
      if (sig === lastSig && !opts.fresh) { setState({ error: undefined }); return; }

      const have = await listReminders(c);
      const held = new Map(have.map((h) => [`${h.id}|${h.device}`, h]));
      const add: ReminderOut[] = [];
      for (const [k, w] of want) {
        if (held.get(k)?.hash === w.hash) continue;
        add.push({
          id: w.id, device: w.d.id, at: w.r.at, hash: w.hash, urgency: w.r.urgent ? "high" : "normal", ttl: w.r.ttl,
          payload: await sealFor(w.d, { title: w.r.title, body: w.r.body, navigate: appUrl(w.r.open), tag: w.id }),
        });
      }
      // not wanted any more; but never another device's timers (only it knows them), nor one already being sent
      const remove = have
        .filter((h) => !want.has(`${h.id}|${h.device}`) && !(h.id.startsWith("t.") && h.device !== self) && h.at > now)
        .map((h) => ({ id: h.id, device: h.device }));
      for (let i = 0; i < Math.max(add.length, remove.length); i += 100) {
        await changeReminders({ add: add.slice(i, i + 100), remove: remove.slice(i, i + 100) }, c);
      }
      lastSig = sig;
      setState({ last: Date.now(), error: undefined });
    } catch (e) {
      setState({ error: e instanceof PushError ? e.message : (e as Error).message || "Couldn't update the reminders." });
    } finally {
      setState({ busy: false });
      running = null;
      if (again) { again = false; void syncReminders(); }
    }
  })();
  return running;
}

/** After turning on or changing the kinds: start from a clean slate. */
export function resyncReminders() { lastSig = ""; return syncReminders({ fresh: true }); }

/** What the Worker holds for this device, with titles from this device's own list (the Worker can't read them). */
export async function comingUp(): Promise<{ at: number; title: string; body?: string }[]> {
  const c = getPushConfig();
  if (!c?.device) return [];
  const have = await listReminders(c, c.device);
  const byId = new Map(state.mine.map((m) => [m.id, m]));
  return have.sort((a, b) => a.at - b.at).map((h) => {
    const m = byId.get(h.id);
    return m ? { at: h.at, title: m.title, body: m.body } : { at: h.at, title: "A reminder", body: "Set by another device; its text is sealed." };
  });
}

// ── the app's icon ────────────────────────────────────────────

/** Nothing goes on the app's icon any more (2026-12-12; it was a 1 while flashcards were due). Clearing it when the
    app opens takes away one an older version or an already-scheduled push left there. */
function clearBadge() {
  const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
  void nav.clearAppBadge?.()?.catch(() => { /* not allowed here */ });
}

// ── when it runs ──────────────────────────────────────────────

let started = false;
export function startReminders() {
  if (started) return;
  started = true;
  listenForTaps();
  let ready = false;
  let timer = 0;
  const soon = (ms: number) => { if (!ready) return; clearTimeout(timer); timer = window.setTimeout(() => void syncReminders(), ms); };
  void (async () => {
    if (vaultConnected()) await whenIdle(); // the first sync of the session, so the schedule starts from the vault as it is
    ready = true;
    void syncReminders({ fresh: true });
  })();
  onSynced(() => soon(1000));
  onLocalChange(() => soon(4000));
  subscribeTimers(() => soon(800));
  subscribeSit(() => soon(800));
  clearBadge();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    clearBadge();
    if (!ready) return;
    void syncReminders({ fresh: true });
  });
}
