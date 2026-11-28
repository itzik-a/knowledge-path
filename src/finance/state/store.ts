/* App state, sealed in localStorage on every change. Every change goes through src/state/actions.ts.
   New fields must be optional in normalize() so older saved copies still load. */
import { useSyncExternalStore } from "react";
import { DEFAULT_SETTINGS, SEED_CATEGORIES, seedState } from "../seed";
import type { AppState } from "../types";
import { b64, unb64 } from "../lib/crypto";
import { DATA, deviceDataKey } from "./lock";

export type { AppState };


export const defaults = (): AppState => seedState();

const arr = <T,>(v: unknown, d: T[]): T[] => (Array.isArray(v) ? (v as T[]) : d);
const obj = <T extends object>(v: unknown): Partial<T> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Partial<T>) : {});

/** Starter categories added after a copy was saved (e.g. Loan payments) join it, at their place in the seed list.
    They carry `updatedAt: 0`, so every device adds the same item and any edit or delete wins over it. */
function withSeedCategories(cats: AppState["categories"]): AppState["categories"] {
  const have = new Set(cats.map((c) => c.id));
  const out = [...cats];
  SEED_CATEGORIES.forEach((c, i) => {
    if (have.has(c.id)) return;
    const prev = SEED_CATEGORIES.slice(0, i).reverse().find((p) => have.has(p.id));
    const at = prev ? out.findIndex((x) => x.id === prev.id) + 1 : 0;
    out.splice(at, 0, c);
    have.add(c.id);
  });
  return out;
}

export function normalize(s: unknown): AppState {
  const d = defaults();
  if (!s || typeof s !== "object") return d;
  const x = s as Partial<AppState>;
  return {
    v: 1,
    sources: arr(x.sources, d.sources).map((src) => ({ ...src, raisePct: src.raisePct ?? 0, feeDepositPct: src.feeDepositPct ?? 0, feeBalancePct: src.feeBalancePct ?? 0, color: src.color ?? 0 })),
    snapshots: arr(x.snapshots, d.snapshots),
    txns: arr(x.txns, d.txns),
    categories: withSeedCategories(arr(x.categories, d.categories)),
    recurring: arr(x.recurring, d.recurring),
    loans: arr(x.loans, []),
    settings: { ...DEFAULT_SETTINGS, ...obj<AppState["settings"]>(x.settings) },
    updatedAt: x.updatedAt || 0,
  };
}

/* Sealed on the device (src/finance/state/lock.ts): the state is localStorage DATA, AES-GCM with this device's key.
   Nothing is in memory while Finance is locked; the views only render once it's open. */
const DATA_AAD = new TextEncoder().encode("knowledge-path:finance-data:v1");
interface SealedData { v: 1; iv: string; data: string }

let state: AppState = defaults();
let isOpen = false;
const listeners = new Set<() => void>();
const localListeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

async function openText(raw: string): Promise<string> {
  const key = deviceDataKey();
  const x = JSON.parse(raw) as SealedData;
  if (!key || x.v !== 1) throw new Error("Finance is locked.");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(x.iv), additionalData: DATA_AAD }, key, unb64(x.data));
  return new TextDecoder().decode(plain);
}

/** Read the sealed copy (Finance just opened). `init` is a state to start from on a new device (Finance Path's). */
export async function openState(init?: unknown) {
  const raw = localStorage.getItem(DATA);
  state = raw ? normalize(JSON.parse(await openText(raw))) : init != null ? normalize(init) : defaults();
  isOpen = true;
  if (!raw) saveLocal();
  emit();
}

/** Finance locked: the state leaves memory. */
export function closeState() {
  isOpen = false;
  state = defaults();
  emit();
}

let writing: Promise<void> = Promise.resolve();
function saveLocal() {
  const key = deviceDataKey();
  if (!isOpen || !key) return;
  const text = JSON.stringify(state);
  const run = async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: DATA_AAD }, key, new TextEncoder().encode(text));
    const out: SealedData = { v: 1, iv: b64(iv), data: b64(data) };
    try { localStorage.setItem(DATA, JSON.stringify(out)); } catch { /* storage full or blocked */ }
  };
  writing = writing.then(run, run);
}
/** Resolves once every change so far is written (tests, and before leaving). */
export const saved = () => writing;

export const getState = () => state;
export const isStateOpen = () => isOpen;

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

/** Apply a local change: copy, mutate, stamp, save, notify. Nothing happens while Finance is locked. */
export function update(fn: (draft: AppState) => void) {
  if (!isOpen) return;
  const next = structuredClone(state);
  fn(next);
  next.updatedAt = Date.now();
  state = next;
  saveLocal();
  emit();
  localListeners.forEach((l) => l());
}

/** Called after changes made on this device (not after sync replaces state). */
export function onLocalChange(l: () => void) {
  localListeners.add(l);
  return () => { localListeners.delete(l); };
}

/** Replace state wholesale (sync brought a newer copy, or a backup was merged in: `local` makes it sync out). */
export function replaceState(s: unknown, opts: { local?: boolean } = {}) {
  if (!isOpen) return;
  state = normalize(s);
  saveLocal();
  emit();
  if (opts.local) localListeners.forEach((l) => l());
}

export function useAppState() {
  return useSyncExternalStore(subscribe, getState);
}

/* Keep two open tabs on the same device in step. */
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key !== DATA || !e.newValue || !isOpen) return;
    openText(e.newValue).then((t) => { state = normalize(JSON.parse(t)); emit(); }).catch(() => { /* ignore */ });
  });
}
