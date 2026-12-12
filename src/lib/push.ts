/* Web Push on this device (PLAN.md §17): the push Worker's address and key (entered once per device, localStorage,
   never the vault), this browser's subscription, signing the device up with the Worker, and the Worker's API.
   What the reminders are and when they change is src/state/reminders.ts; sealing them is shared/webpush.ts. */
import { useSyncExternalStore } from "react";
import { b64url, fromB64url, pushPayload, sealPush, type PushKeys } from "../../shared/webpush.ts";
import type { ReminderKind } from "../../shared/reminders.ts";

export type { ReminderKind };
/** What a device can ask to be reminded of (stored with its record on the Worker, so the other devices, which
    work out its reminders too, see it). */
export const KINDS: { id: ReminderKind; label: string; hint: string }[] = [
  { id: "fasts", label: "Fasts", hint: "When a fast reaches the length chosen when it started." },
  { id: "halfway", label: "Halfway through a fast", hint: "Also at half the length." },
  { id: "habits", label: "Habits not done yet", hint: "At the time set on a habit (its Edit sheet), on days it's still due." },
  { id: "notes", label: "Reminders on notes", hint: "The ones you set on a page (Remind me… in its menu) or with New reminder." },
  { id: "timers", label: "Cook and session timers", hint: "When a timer started on this device ends while the app is closed." },
];
export const DEFAULT_KINDS: ReminderKind[] = ["fasts", "habits", "notes", "timers"];
/** Every kind there is now. A device saved before a kind existed gets it if it's on by default (`known` says which
    kinds the device has seen, so one switched off stays off). */
const ALL_KINDS: ReminderKind[] = ["fasts", "halfway", "habits", "notes", "timers"];
/** The kinds there were before `known` was kept (PLAN.md §17). "cards" and "badge" (flashcards, and a 1 on the
    app's icon) were taken out on 2026-12-12: a device that had them drops them. */
const FIRST_KINDS: string[] = ["fasts", "halfway", "habits", "cards", "timers", "badge"];
const isKind = (k: unknown): k is ReminderKind => (ALL_KINDS as unknown[]).includes(k);

export interface PushConfig {
  /** the Worker's address for this app: https://push-worker.<account>.workers.dev/knowledge-path */
  url: string;
  key: string;
  /** this device's id on the Worker, once it signed up */
  device?: string;
  name?: string;
  kinds: ReminderKind[];
  /** the subscription it signed up with */
  endpoint?: string;
  /** the kinds this device knew of when it last saved (see ALL_KINDS) */
  known?: ReminderKind[];
}

const KEY = "knowledgePath.push";
const ls = new Set<() => void>();
let cfg: PushConfig | null = load();

function load(): PushConfig | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!v || typeof v.url !== "string" || typeof v.key !== "string") return null;
    const c: PushConfig = { kinds: DEFAULT_KINDS, ...v };
    const known: string[] = Array.isArray(c.known) ? c.known : FIRST_KINDS;
    const kinds = Array.isArray(c.kinds) ? c.kinds.filter(isKind) : DEFAULT_KINDS;
    const added = DEFAULT_KINDS.filter((k) => !known.includes(k) && !kinds.includes(k));
    // the Worker's record is brought in line by checkSignUp (its kinds differ now)
    return { ...c, kinds: [...kinds, ...added], known: ALL_KINDS };
  } catch { return null; }
}
function save(next: PushConfig | null) {
  if (next) next = { ...next, known: ALL_KINDS };
  cfg = next;
  try { if (next) localStorage.setItem(KEY, JSON.stringify(next)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
  ls.forEach((l) => l());
}
export const getPushConfig = () => cfg;
export const usePushConfig = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => cfg);
export function patchPushConfig(p: Partial<PushConfig>) { if (cfg) save({ ...cfg, ...p }); }

// ── what this browser can do ──────────────────────────────────

export interface PushSupport {
  ok: boolean;
  /** why not, in words */
  why?: string;
  /** an iPhone or iPad */
  ios: boolean;
  /** opened from the Home Screen (or the Dock), not a browser tab */
  installed: boolean;
}

export function pushSupport(): PushSupport {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  const has = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (has) return { ok: true, ios, installed };
  return {
    ok: false, ios, installed,
    why: ios && !installed
      ? "On the iPhone and iPad, reminders work only in the app on the Home Screen: in Safari, Share → Add to Home Screen, then open it from there."
      : "This browser can't receive push notifications.",
  };
}

export const permission = (): NotificationPermission | "unsupported" => ("Notification" in window ? Notification.permission : "unsupported");

/** A name for this device, to tell it apart in the list. */
export function guessName(): string {
  const ua = navigator.userAgent;
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iPad";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "browser";
  const os = /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : "";
  return [os, browser].filter(Boolean).join(" ");
}

// ── the setup line ────────────────────────────────────────────

/** One line with the address and the key, to copy from one device and paste on another. */
export const setupLine = (c: Pick<PushConfig, "url" | "key">) => `${c.url}#${c.key}`;

export function parseSetup(line: string): { url: string; key: string } | null {
  const t = line.trim();
  const i = t.indexOf("#");
  if (i < 0) return null;
  const url = t.slice(0, i).replace(/\/+$/, ""), key = t.slice(i + 1).trim();
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" && u.hostname !== "localhost" && u.hostname !== "127.0.0.1") return null;
  } catch { return null; }
  return key ? { url, key } : null;
}

// ── the Worker's API ──────────────────────────────────────────

export class PushError extends Error {
  readonly status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

async function call<T>(c: Pick<PushConfig, "url" | "key">, path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${c.url}/${path}`, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${c.key}`, ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new PushError(navigator.onLine ? "Can't reach the reminders server." : "Offline.", 0);
  }
  const data = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) {
    const why = res.status === 401 ? "The reminders key isn't right." : res.status === 404 ? "No reminders server at that address." : data.error ?? `The server answered ${res.status}.`;
    throw new PushError(why, res.status);
  }
  return data as T;
}

export interface WorkerDevice {
  id: string; name: string; endpoint: string; p256dh: string; auth: string; kinds: string[];
  added: number; updated: number; lastSent?: number; lastStatus?: number; lastError?: string;
}
export interface WorkerReminder { id: string; device: string; at: number; next: number; hash: string; urgency: string; ttl: number; tries: number }
export interface ReminderOut { id: string; device: string; at: number; hash: string; payload: string; urgency?: "very-low" | "low" | "normal" | "high"; ttl?: number }

/** Check an address and key: the Worker's public key. */
export const vapidKey = (c: Pick<PushConfig, "url" | "key">) => call<{ key: string }>(c, "vapid").then((r) => r.key);
export const listDevices = (c = need()) => call<{ devices: WorkerDevice[] }>(c, "devices").then((r) => r.devices);
export const listReminders = (c = need(), device?: string) => call<{ reminders: WorkerReminder[] }>(c, `reminders${device ? `?device=${encodeURIComponent(device)}` : ""}`).then((r) => r.reminders);
export const changeReminders = (body: { add: ReminderOut[]; remove: ({ id: string; device: string } | string)[] }, c = need()) =>
  call<{ added: number; removed: number; total: number }>(c, "reminders", { method: "POST", body });
export const deleteDevice = (id: string, c = need()) => call<{ removed: boolean }>(c, `devices/${encodeURIComponent(id)}`, { method: "DELETE" });

function need(): PushConfig {
  if (!cfg) throw new PushError("Reminders aren't connected on this device.", 0);
  return cfg;
}

/** Save the address and key (checked first). */
export async function connectPush(url: string, key: string) {
  const c = { url: url.replace(/\/+$/, ""), key: key.trim() };
  await vapidKey(c);
  save({ ...c, kinds: cfg?.kinds ?? DEFAULT_KINDS });
}

/** Forget the address and key here (turning reminders off first, if they're on). */
export async function disconnectPush() {
  if (cfg?.device) await turnOff().catch(() => { /* the server may be gone */ });
  save(null);
}

// ── this browser's subscription ───────────────────────────────

/** The service worker's registration; registers it if the app hasn't (dev builds don't). */
async function registration(): Promise<ServiceWorkerRegistration> {
  const r = await navigator.serviceWorker.getRegistration();
  if (r) return r;
  await navigator.serviceWorker.register("./sw.js");
  return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const r = await navigator.serviceWorker.getRegistration();
  return (await r?.pushManager.getSubscription()) ?? null;
}

const keysOf = (s: PushSubscription): PushKeys => {
  const k = s.toJSON().keys ?? {};
  return { p256dh: k.p256dh ?? "", auth: k.auth ?? "" };
};
const newId = () => b64url(crypto.getRandomValues(new Uint8Array(12)));

/** Subscribe (with the Worker's key) and sign this device up, or update its record. */
async function signUp(c: PushConfig, name: string): Promise<PushConfig> {
  const reg = await registration();
  const server = fromB64url(await vapidKey(c));
  let sub = await reg.pushManager.getSubscription();
  // a subscription made with another server key can't be used: start again
  const made = sub?.options.applicationServerKey;
  if (sub && made && b64url(new Uint8Array(made)) !== b64url(server)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: server });
  const device = c.device ?? newId();
  const { p256dh, auth } = keysOf(sub);
  await call(c, `devices/${device}`, { method: "PUT", body: { name, endpoint: sub.endpoint, p256dh, auth, kinds: c.kinds } });
  const next = { ...c, device, name, endpoint: sub.endpoint };
  save(next);
  return next;
}

/** Turn reminders on for this device: asks for permission, so call it straight from a tap (iOS requires that). */
export async function turnOn(name: string): Promise<void> {
  const c = need();
  // asked before anything else is awaited, so it's still inside the tap
  const asked = Notification.requestPermission();
  if ((await asked) !== "granted") throw new PushError("Notifications aren't allowed for this app. Allow them in the system's settings (on the iPhone: Settings → Notifications → Knowledge Hub), then try again.", 0);
  await signUp(c, name.trim() || guessName());
}

/** Turn them off here: the device leaves the Worker (its reminders go too) and the subscription ends. */
export async function turnOff(): Promise<void> {
  const c = need();
  const sub = await currentSubscription();
  await sub?.unsubscribe().catch(() => {});
  if (c.device) await deleteDevice(c.device, c).catch((e) => { if (!(e instanceof PushError && e.status === 404)) throw e; });
  save({ ...c, device: undefined, endpoint: undefined });
}

/** Change this device's name or kinds on the Worker. */
export async function updateDevice(p: { name?: string; kinds?: ReminderKind[] }): Promise<void> {
  const c = need();
  const next = { ...c, ...p };
  save(next);
  if (c.device) await signUp(next, next.name ?? guessName());
}

/** On start: if reminders are on here but the subscription changed or the Worker dropped the device (iOS ends a
    subscription now and then), sign up again. Needs permission already granted; returns what it did. */
export async function checkSignUp(devices?: WorkerDevice[]): Promise<"ok" | "signed-up" | "off" | "needs-tap"> {
  const c = cfg;
  if (!c?.device) return "off";
  if (permission() !== "granted") return "needs-tap";
  const sub = await currentSubscription();
  const list = devices ?? await listDevices(c);
  const mine = list.find((d) => d.id === c.device);
  if (sub && mine && mine.endpoint === sub.endpoint && sameKinds(mine.kinds, c.kinds)) return "ok";
  try { await signUp(c, c.name ?? guessName()); return "signed-up"; } catch { return "needs-tap"; }
}

const sameKinds = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));

/** The app's address, for a notification's tap: this page without its hash, plus a route. */
export const appUrl = (route = "#home") => `${location.origin}${location.pathname}${route.startsWith("#") ? route : `#${route}`}`;

/** Seal a notification for a device. */
export async function sealFor(d: PushKeys, n: Parameters<typeof pushPayload>[0]): Promise<string> {
  return b64url(await sealPush(pushPayload(n), d));
}

/** Send a test to this device, now or in `delay` seconds; resolves to the push service's answer for "now". */
export async function sendTest(delay = 0): Promise<{ status?: number; error?: string; queued?: number }> {
  const c = need();
  if (!c.device) throw new PushError("Turn reminders on for this device first.", 0);
  const sub = await currentSubscription();
  if (!sub) throw new PushError("This device has no subscription any more: turn reminders on again.", 0);
  const payload = await sealFor(keysOf(sub), {
    title: "Knowledge Hub", body: delay ? `The test you asked for ${delay >= 60 ? `${Math.round(delay / 60)} min` : `${delay} s`} ago. Reminders work here.` : "Reminders work on this device.",
    navigate: appUrl("#home"), tag: "test",
  });
  return call(c, "test", { method: "POST", body: { device: c.device, payload, delay } });
}

/** A tap on a notification while the app is open: the service worker asks it to go to the reminder's route. */
export function listenForTaps() {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.addEventListener("message", (e: MessageEvent) => {
    const m = e.data as { kind?: string; url?: string } | null;
    if (m?.kind !== "open" || typeof m.url !== "string") return;
    try {
      const u = new URL(m.url);
      if (u.origin === location.origin && u.pathname === location.pathname && u.hash && u.hash !== location.hash) location.hash = u.hash;
    } catch { /* not a URL */ }
  });
}
