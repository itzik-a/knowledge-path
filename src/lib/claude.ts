/* Claude from this device (PLAN.md §16, §21): one key per device for every feature that asks Claude (Ask the vault,
   /ask in a note, Explain, link summaries, profiles, Explore, roadmaps, flashcards, recipes, Nutrition's estimate and food lookup,
   handwriting), kept on this device only (sealed, src/lib/secrets.ts), never in the vault, so what's sent goes from here
   to Anthropic and nowhere else (the vault's Action never calls Claude). The SDK is loaded the first time
   it's used. Which model each feature uses is one choice for all devices (`claudeModels` in `.hub/settings.json`, only
   what isn't the default). Each call's cost goes into a per-device tally by month (`knowledgePath.claudeSpend`), shown in Vault &
   settings → Claude. */
import { useSyncExternalStore } from "react";
import type Anthropic from "@anthropic-ai/sdk";
import { changeSetting, readSettings, useSettings } from "../state/settings";
import { getSecret, setSecret } from "./secrets";

const KEY = "knowledgePath.claudeKey";
const SPEND = "knowledgePath.claudeSpend";

export const HAIKU = "claude-haiku-5-5";
export const SONNET = "claude-sonnet-5-5";
export const OPUS = "claude-opus-5-5";
/** $ per million tokens, in and out (2026-11 list prices). */
const PRICE: Record<string, [number, number]> = { [HAIKU]: [0.1, 0.5], [SONNET]: [2, 10], [OPUS]: [4, 20] };

const listeners = new Set<() => void>();
const emit = () => { listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const claudeKey = () => getSecret(KEY) ?? "";
export function setClaudeKey(k: string | null) {
  void setSecret(KEY, k?.trim() ? k.trim() : null);
  emit();
}
export const useClaudeKey = () => useSyncExternalStore(subscribe, claudeKey);

// ── which model each feature uses ────────────────────────────────
export const MODELS: { id: string; label: string; name: string; hint: string }[] = [
  { id: HAIKU, label: "Haiku", name: "Claude Haiku", hint: "fastest, cheapest" },
  { id: SONNET, label: "Sonnet", name: "Claude Sonnet", hint: "better answers, about 20× Haiku" },
  { id: OPUS, label: "Opus", name: "Claude Opus", hint: "the most capable, about 2× Sonnet" },
];
export type ClaudeFeature = "ask" | "note" | "explain" | "summary" | "profile" | "explore" | "roadmap" | "cards" | "recipe" | "recipePage" | "estimate" | "food" | "handwriting" | "words" | "clip" | "trips" | "link" | "fetch" | "coach";
export const FEATURES: { id: ClaudeFeature; label: string }[] = [
  { id: "ask", label: "Ask the vault" },
  { id: "note", label: "Ask about a note" },
  { id: "explain", label: "Explain" },
  { id: "summary", label: "Link summaries" },
  { id: "link", label: "Ask about a link" },
  { id: "fetch", label: "Save a page" },
  { id: "profile", label: "People's profiles" },
  { id: "explore", label: "Explore a topic" },
  { id: "roadmap", label: "Roadmaps" },
  { id: "cards", label: "Flashcards" },
  { id: "recipe", label: "Recipes" },
  { id: "recipePage", label: "Recipe from a page" },
  { id: "estimate", label: "Meal estimate" },
  { id: "food", label: "Food lookup" },
  { id: "handwriting", label: "Handwriting" },
  { id: "words", label: "Words" },
  { id: "clip", label: "Clipboard" },
  { id: "trips", label: "Trips: getting there" },
  { id: "coach", label: "Writing coach" },
];
const DEFAULT_MODEL: Record<ClaudeFeature, string> = {
  ask: SONNET, note: SONNET, cards: HAIKU, explain: SONNET, summary: HAIKU, profile: OPUS, explore: OPUS, roadmap: OPUS,
  recipe: SONNET, recipePage: HAIKU, estimate: HAIKU, food: SONNET, handwriting: HAIKU, words: HAIKU, clip: HAIKU, trips: SONNET,
  link: SONNET, fetch: HAIKU, coach: SONNET,
};

/** The model a feature uses unless one is chosen. */
export const defaultModelFor = (f: ClaudeFeature) => DEFAULT_MODEL[f];

type Models = Partial<Record<ClaudeFeature, string>>;
function modelsOf(s: Record<string, unknown>): Models {
  const m = s.claudeModels;
  return m && typeof m === "object" && !Array.isArray(m) ? m as Models : {};
}
/** The model a feature uses (one choice for all devices; an unknown id falls back to the default). */
export function modelFor(f: ClaudeFeature, s = readSettings()): string {
  const m = modelsOf(s)[f];
  return m && MODELS.some((x) => x.id === m) ? m : DEFAULT_MODEL[f];
}
export function setModelFor(f: ClaudeFeature, id: string) {
  const all = { ...modelsOf(readSettings()) };
  if (id === DEFAULT_MODEL[f]) delete all[f]; else all[f] = id;
  const label = FEATURES.find((x) => x.id === f)?.label ?? f;
  changeSetting("claudeModels", Object.keys(all).length ? all : undefined, `${label} uses ${modelName(id)} on every device`);
}
export const useModelFor = (f: ClaudeFeature) => modelFor(f, useSettings());
/** "Claude Sonnet" for a model id. */
export const modelName = (id: string) => MODELS.find((m) => m.id === id)?.name ?? "Claude";

/** A client with this device's key (the SDK loaded on first use). */
export async function claudeClient(): Promise<{ client: Anthropic; Anthropic: typeof Anthropic }> {
  const { default: A } = await import("@anthropic-ai/sdk");
  return { client: new A({ apiKey: claudeKey(), dangerouslyAllowBrowser: true, maxRetries: 2, timeout: 90_000 }), Anthropic: A };
}

/** A message to show for a failed call (the SDK's typed errors). */
export function claudeError(e: unknown, A: typeof Anthropic): Error {
  if (e instanceof A.AuthenticationError || e instanceof A.PermissionDeniedError) return new Error("The Claude key was refused: check it in Vault & settings → Claude");
  if (e instanceof A.RateLimitError) return new Error("Too many requests just now: try again in a minute");
  if (e instanceof A.APIConnectionError) return new Error("Couldn't reach Claude: are you online?");
  if (e instanceof A.APIError) return new Error(`Claude answered with an error (${e.status ?? "?"})`);
  if (e instanceof A.AnthropicError && /parse structured output/i.test(e.message)) return new Error("The answer didn't come back whole; try again");
  return e instanceof Error ? e : new Error(String(e));
}

// ── what this device spent ───────────────────────────────────────
type Usage = {
  input_tokens: number; output_tokens: number; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};
/** $ per web search (web fetches cost only their tokens). */
const PER_SEARCH = 0.01;
const month = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
function readSpend(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SPEND) ?? "{}") as Record<string, number>; } catch { return {}; }
}

/** The cost of one call, in dollars. */
export function costOf(model: string, u: Usage): number {
  const [inP, outP] = PRICE[model] ?? PRICE[OPUS];
  const input = u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1;
  return (input * inP + u.output_tokens * outP) / 1e6 + (u.server_tool_use?.web_search_requests ?? 0) * PER_SEARCH;
}

/** Add a call to this month's tally (the last 6 months are kept). */
export function recordSpend(model: string, u: Usage): number {
  const usd = costOf(model, u);
  const all = readSpend();
  const m = month();
  all[m] = (all[m] ?? 0) + usd;
  for (const k of Object.keys(all).sort().slice(0, -6)) delete all[k];
  localStorage.setItem(SPEND, JSON.stringify(all));
  emit();
  return usd;
}

export const spentThisMonthHere = () => readSpend()[month()] ?? 0;
export const useSpentHere = () => useSyncExternalStore(subscribe, spentThisMonthHere);
