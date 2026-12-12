/* Claude's "How do I get there?" for a trip's legs (PLAN.md §34, milestone 136): the prompt, and its answer read back
   into leg lines ("🚋 Tram 15E from Praça da Figueira · 25 min · €3.10"). DOM- and Node-free; asked from the device
   with its own key only (src/state/tripLegs.ts), never by itself. */
import { distanceKm, kmText, type LatLng } from "./geo.ts";
import { MODES } from "./trips.ts";

export interface LegStop { name: string; lat?: number; lng?: number; time?: string }
export interface LegAsk {
  /** the trip's cities and countries, for context */
  where: string[];
  /** the day's date (timetables differ on Sundays and holidays) */
  date?: string;
  /** the stops in order; a leg is asked from each to the next */
  stops: LegStop[];
  /** only these legs (index of the stop it starts from); all when missing */
  only?: number[];
}

export const LEGS_SYSTEM = `You plan how a traveller gets from one stop of a day to the next in a city they are visiting.
Search the web for current public transport (lines, where to board, how often, the fare) when it helps; walking is best for short hops.
For each leg give the simplest good way: the mode, a short line naming the line or route and where to get on or off, the minutes door to door, and the single fare in local currency when there is one.
Keep each line under 90 characters. Write in English. Don't explain your searching.
End with one JSON object and nothing after it:
{"legs":[{"from":0,"mode":"walk|tram|bus|metro|train|ferry|taxi|car|bike|cable car","line":"…","minutes":25,"fare":"€3.10","tip":"optional, a few words"}]}
"from" is the number of the stop the leg starts at.`;

const at = (s: LegStop) => (s.lat != null && s.lng != null ? ` (${s.lat.toFixed(5)}, ${s.lng.toFixed(5)})` : "");

export function legsPrompt(a: LegAsk): string {
  const legs = a.stops.slice(0, -1).map((_, i) => i).filter((i) => !a.only || a.only.includes(i));
  const stops = a.stops.map((s, i) => `${i}. ${s.name}${at(s)}${s.time ? ` at ${s.time}` : ""}`);
  const far = legs.map((i) => {
    const x = a.stops[i], y = a.stops[i + 1];
    return x.lat != null && y.lat != null ? `${i} → ${i + 1}: ${kmText(distanceKm(x as LatLng, y as LatLng))} as the crow flies` : `${i} → ${i + 1}`;
  });
  return [
    `Trip: ${a.where.join(", ") || "(the places below)"}${a.date ? `, on ${a.date}` : ""}.`,
    "", "The day's stops, in order:", ...stops,
    "", `Legs to plan (${legs.length}):`, ...far,
  ].join("\n");
}

const MODE_WORDS: Record<string, string> = {
  walk: "🚶", walking: "🚶", foot: "🚶", tram: "🚋", streetcar: "🚋", bus: "🚌", coach: "🚌", metro: "🚇", subway: "🚇",
  underground: "🚇", train: "🚆", rail: "🚆", ferry: "⛴️", boat: "⛴️", taxi: "🚕", uber: "🚕", car: "🚗", drive: "🚗",
  bike: "🚲", bicycle: "🚲", scooter: "🛵", "cable car": "🚠", funicular: "🚠", gondola: "🚠", flight: "✈️",
};

export interface AnsweredLeg { from: number; text: string; tip?: string }

/** A leg as the app writes it: the mode's icon, the line, then minutes and fare after ` · `. */
export function legFromAnswer(x: { mode?: string; line?: string; minutes?: number | null; fare?: string | null }): string {
  const m = (x.mode ?? "").trim().toLowerCase();
  const icon = MODE_WORDS[m] ?? MODES.find((k) => k.label.toLowerCase() === m)?.icon ?? "🚶";
  let line = (x.line ?? "").replace(/\s+/g, " ").trim();
  if (!line) line = MODES.find((k) => k.icon === icon)?.label ?? "Walk";
  // a line that already starts with an icon keeps only ours
  line = line.replace(/^\p{Extended_Pictographic}️?\s*/u, "");
  const parts = [`${icon} ${line}`];
  if (x.minutes != null && x.minutes > 0 && !/\d\s*min/i.test(line)) parts.push(`${Math.round(x.minutes)} min`);
  if (x.fare && x.fare.trim() && !line.includes(x.fare.trim())) parts.push(x.fare.trim());
  return parts.join(" · ");
}

/** Claude's answer (the last JSON object of its text, already parsed) → legs, for stops that have a next one. */
export function readLegs(json: unknown, stops: number): AnsweredLeg[] {
  const legs = (json as { legs?: unknown })?.legs;
  if (!Array.isArray(legs)) return [];
  const out: AnsweredLeg[] = [];
  for (const x of legs) {
    if (!x || typeof x !== "object") continue;
    const from = Number((x as { from?: unknown }).from);
    if (!Number.isInteger(from) || from < 0 || from >= stops - 1 || out.some((o) => o.from === from)) continue;
    const r = x as { mode?: string; line?: string; minutes?: number; fare?: string; tip?: string };
    out.push({ from, text: legFromAnswer(r), ...(r.tip?.trim() ? { tip: r.tip.trim() } : {}) });
  }
  return out.sort((a, b) => a.from - b.from);
}
