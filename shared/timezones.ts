/* Time zones for the launcher's instant answers (PLAN.md §28; DOM- and Node-free, tests in tests/timezones.test.ts):
   "time in tokyo", "tokyo time", "3pm ny in tel aviv", "15:00 london to israel", "9am in london" (from here). Places are
   short names and cities below, then every IANA zone's own city (`Intl.supportedValuesOf`). Times are shown 24-hour. */
import type { Answer } from "./calc.ts";

/** Names people type → IANA zone. */
const ALIASES: Record<string, string> = {
  "new york": "America/New_York", ny: "America/New_York", nyc: "America/New_York", boston: "America/New_York", miami: "America/New_York",
  washington: "America/New_York", dc: "America/New_York", atlanta: "America/New_York", philadelphia: "America/New_York",
  est: "America/New_York", edt: "America/New_York", et: "America/New_York", eastern: "America/New_York",
  chicago: "America/Chicago", cst: "America/Chicago", cdt: "America/Chicago", central: "America/Chicago", austin: "America/Chicago",
  dallas: "America/Chicago", houston: "America/Chicago",
  denver: "America/Denver", mst: "America/Denver", mdt: "America/Denver", mountain: "America/Denver",
  "los angeles": "America/Los_Angeles", la: "America/Los_Angeles", "san francisco": "America/Los_Angeles", sf: "America/Los_Angeles",
  seattle: "America/Los_Angeles", "silicon valley": "America/Los_Angeles", pst: "America/Los_Angeles", pdt: "America/Los_Angeles",
  pt: "America/Los_Angeles", pacific: "America/Los_Angeles", california: "America/Los_Angeles",
  toronto: "America/Toronto", montreal: "America/Toronto", vancouver: "America/Vancouver", "mexico city": "America/Mexico_City",
  "sao paulo": "America/Sao_Paulo", "são paulo": "America/Sao_Paulo", brazil: "America/Sao_Paulo", "buenos aires": "America/Argentina/Buenos_Aires",
  london: "Europe/London", uk: "Europe/London", england: "Europe/London", britain: "Europe/London", bst: "Europe/London",
  dublin: "Europe/Dublin", ireland: "Europe/Dublin",
  paris: "Europe/Paris", france: "Europe/Paris", cet: "Europe/Paris", cest: "Europe/Paris", berlin: "Europe/Berlin", germany: "Europe/Berlin",
  madrid: "Europe/Madrid", spain: "Europe/Madrid", barcelona: "Europe/Madrid", rome: "Europe/Rome", italy: "Europe/Rome", milan: "Europe/Rome",
  amsterdam: "Europe/Amsterdam", netherlands: "Europe/Amsterdam", holland: "Europe/Amsterdam", brussels: "Europe/Brussels",
  lisbon: "Europe/Lisbon", portugal: "Europe/Lisbon", porto: "Europe/Lisbon", zurich: "Europe/Zurich", switzerland: "Europe/Zurich",
  vienna: "Europe/Vienna", prague: "Europe/Prague", warsaw: "Europe/Warsaw", poland: "Europe/Warsaw", krakow: "Europe/Warsaw",
  athens: "Europe/Athens", greece: "Europe/Athens", istanbul: "Europe/Istanbul", turkey: "Europe/Istanbul",
  kyiv: "Europe/Kyiv", kiev: "Europe/Kyiv", ukraine: "Europe/Kyiv", moscow: "Europe/Moscow", russia: "Europe/Moscow",
  stockholm: "Europe/Stockholm", oslo: "Europe/Oslo", copenhagen: "Europe/Copenhagen", helsinki: "Europe/Helsinki",
  israel: "Asia/Jerusalem", "tel aviv": "Asia/Jerusalem", tlv: "Asia/Jerusalem", jerusalem: "Asia/Jerusalem", haifa: "Asia/Jerusalem",
  idt: "Asia/Jerusalem", "ישראל": "Asia/Jerusalem", "תל אביב": "Asia/Jerusalem", "ירושלים": "Asia/Jerusalem",
  cairo: "Africa/Cairo", egypt: "Africa/Cairo", dubai: "Asia/Dubai", uae: "Asia/Dubai", "abu dhabi": "Asia/Dubai",
  india: "Asia/Kolkata", mumbai: "Asia/Kolkata", delhi: "Asia/Kolkata", "new delhi": "Asia/Kolkata", bangalore: "Asia/Kolkata",
  bengaluru: "Asia/Kolkata", kolkata: "Asia/Kolkata", calcutta: "Asia/Kolkata", chennai: "Asia/Kolkata",
  "ho chi minh": "Asia/Ho_Chi_Minh", saigon: "Asia/Ho_Chi_Minh", hanoi: "Asia/Bangkok", vietnam: "Asia/Ho_Chi_Minh", kathmandu: "Asia/Kathmandu", nepal: "Asia/Kathmandu", bangkok: "Asia/Bangkok", thailand: "Asia/Bangkok", singapore: "Asia/Singapore", "hong kong": "Asia/Hong_Kong",
  beijing: "Asia/Shanghai", shanghai: "Asia/Shanghai", china: "Asia/Shanghai", taipei: "Asia/Taipei", taiwan: "Asia/Taipei",
  tokyo: "Asia/Tokyo", japan: "Asia/Tokyo", jst: "Asia/Tokyo", osaka: "Asia/Tokyo", kyoto: "Asia/Tokyo",
  seoul: "Asia/Seoul", korea: "Asia/Seoul", kst: "Asia/Seoul",
  sydney: "Australia/Sydney", australia: "Australia/Sydney", aest: "Australia/Sydney", melbourne: "Australia/Melbourne",
  perth: "Australia/Perth", auckland: "Pacific/Auckland", "new zealand": "Pacific/Auckland", nz: "Pacific/Auckland",
  honolulu: "Pacific/Honolulu", hawaii: "Pacific/Honolulu",
  utc: "UTC", gmt: "UTC", z: "UTC", zulu: "UTC",
  "ניו יורק": "America/New_York", "לונדון": "Europe/London", "פריז": "Europe/Paris", "טוקיו": "Asia/Tokyo",
};

const fold = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[._]/g, " ").replace(/\s+/g, " ").trim();

let cities: Map<string, string> | null = null;
/** Every IANA zone by its city ("buenos aires", "kolkata", "ho chi minh"). */
function zoneCities(): Map<string, string> {
  if (cities) return cities;
  cities = new Map();
  const all = (Intl as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [];
  for (const z of all) {
    const city = z.split("/").pop();
    if (city) cities.set(fold(city), z);
  }
  return cities;
}

/** A place's zone (null: not a place). */
export function zoneOf(place: string): string | null {
  const p = fold(place).replace(/^the\s+/, "");
  if (!p) return null;
  return ALIASES[p] ?? zoneCities().get(p) ?? null;
}

/** A name to show for a zone: the place as typed, capitalised. */
function placeName(typed: string, zone: string): string {
  const t = typed.trim();
  if (t.length <= 3 || zone === "UTC") return zone === "UTC" ? "UTC" : (zone.split("/").pop() ?? zone).replace(/_/g, " ");
  return /[A-Z]/.test(t) ? t : t.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase());
}

// ── clocks ───────────────────────────────────────────────────────────────────

interface Wall { y: number; mo: number; d: number; h: number; mi: number; wd: string }

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function wallIn(zone: string, at: number): Wall {
  let f = fmtCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", weekday: "short" });
    fmtCache.set(zone, f);
  }
  const p: Record<string, string> = {};
  for (const x of f.formatToParts(new Date(at))) p[x.type] = x.value;
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, wd: p.weekday };
}

/** Minutes the zone is ahead of UTC at `at`. */
export function offsetMin(zone: string, at: number): number {
  const w = wallIn(zone, at);
  return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi) - Math.floor(at / 60000) * 60000) / 60000);
}

/** The moment it's h:mi on y-mo-d in `zone`. */
function instantOf(zone: string, y: number, mo: number, d: number, h: number, mi: number): number {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let at = guess - offsetMin(zone, guess) * 60000;
  at = guess - offsetMin(zone, at) * 60000;
  return at;
}

const two = (n: number) => String(n).padStart(2, "0");
const hm = (w: Wall) => `${two(w.h)}:${two(w.mi)}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayText = (w: Wall) => `${w.wd} ${w.d} ${MONTHS[w.mo - 1]}`;
const dayKey = (w: Wall) => w.y * 10000 + w.mo * 100 + w.d;

function utcText(min: number): string {
  if (!min) return "UTC";
  const a = Math.abs(min);
  return `UTC${min > 0 ? "+" : "−"}${Math.floor(a / 60)}${a % 60 ? ":" + two(a % 60) : ""}`;
}

function gapText(diff: number, there: string, here = "you"): string {
  if (!diff) return `the same time as ${here}`;
  const a = Math.abs(diff);
  const h = `${Math.floor(a / 60)}${a % 60 ? `:${two(a % 60)}` : ""} h`;
  return `${there} is ${h} ${diff > 0 ? "ahead of" : "behind"} ${here}`;
}

// ── what's typed ─────────────────────────────────────────────────────────────

/** "3pm", "3:30 pm", "15:00", "noon", "midnight" → minutes after midnight. Bare numbers aren't times. */
export function readClock(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (t === "noon" || t === "midday") return 720;
  if (t === "midnight") return 0;
  let m = /^(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m?\.?$/.exec(t);
  if (m) {
    const h = +m[1], mi = +(m[2] ?? 0);
    if (h < 1 || h > 12 || mi > 59) return null;
    return ((h % 12) + (m[3] === "p" ? 12 : 0)) * 60 + mi;
  }
  m = /^(\d{1,2})[:.](\d{2})$/.exec(t);
  if (m) {
    const h = +m[1], mi = +m[2];
    return h < 24 && mi < 60 ? h * 60 + mi : null;
  }
  return null;
}

const TIME_RE = String.raw`(noon|midday|midnight|\d{1,2}(?::\d{2})?\s*[ap]\.?m?\.?|\d{1,2}[:.]\d{2})`;

/** The answer for a time question, or null. `here`: this device's zone (tests pass one). */
export function timeAnswer(q: string, now: Date, here = Intl.DateTimeFormat().resolvedOptions().timeZone): Answer | null {
  const s = q.trim().replace(/\?$/, "").replace(/\s+/g, " ");
  const at = now.getTime();

  // the time somewhere now: "time in tokyo", "tokyo time", "what time is it in london", "now in utc"
  const nowRe = [
    /^(?:what(?:'s| is)? the )?time (?:is it )?(?:now )?in (.+)$/i,
    /^what time is it in (.+)$/i,
    /^now in (.+)$/i,
    /^time (.+)$/i,
    /^(.+?) time(?: now)?$/i,
    /^השעה ב(.+)$/,
  ];
  for (const re of nowRe) {
    const m = re.exec(s);
    if (!m) continue;
    const z = zoneOf(m[1]);
    if (!z) continue;
    const w = wallIn(z, at);
    const mine = wallIn(here, at);
    const off = offsetMin(z, at), diff = off - offsetMin(here, at);
    const place = placeName(m[1], z);
    const day = dayKey(w) !== dayKey(mine) ? ` · ${dayText(w)}` : "";
    return {
      title: `${hm(w)}${day ? ` ${w.wd}` : ""}`,
      sub: `Time in ${place}${day || ` · ${dayText(w)}`} · ${gapText(diff, place)} (${utcText(off)})`,
      copy: hm(w),
      line: `${hm(w)} in ${place}`,
    };
  }

  // a time somewhere else: "3pm ny in tel aviv", "15:00 london to israel", "9am in london" (from here), "3pm tokyo" (to here)
  const m = new RegExp(`^${TIME_RE}(?: (.+?))??(?: (?:in|to|into|->|→) (.+))?$`, "i").exec(s);
  if (!m) return null;
  const clock = readClock(m[1]);
  if (clock == null) return null;
  let fromPlace = m[2], toPlace = m[3];
  if (!fromPlace && !toPlace) return null;
  // "9am in london": from here
  const fromZ = fromPlace ? zoneOf(fromPlace) : here;
  const toZ = toPlace ? zoneOf(toPlace) : here;
  if (!fromZ || !toZ) return null;
  if (!fromPlace) fromPlace = "here";
  if (!toPlace) toPlace = "here";
  // the day: today where the time is
  const today = wallIn(fromZ, at);
  const inst = instantOf(fromZ, today.y, today.mo, today.d, Math.floor(clock / 60), clock % 60);
  const a = wallIn(fromZ, inst), b = wallIn(toZ, inst);
  const fromName = fromPlace === "here" ? "here" : placeName(fromPlace, fromZ);
  const toName = toPlace === "here" ? "here" : placeName(toPlace, toZ);
  const diff = offsetMin(toZ, inst) - offsetMin(fromZ, inst);
  const nextDay = dayKey(b) !== dayKey(a) ? ` ${b.wd}` : "";
  const toLabel = toName === "here" ? "here" : `in ${toName}`;
  const fromLabel = fromName === "here" ? "here" : `in ${fromName}`;
  return {
    title: `${hm(b)}${nextDay} ${toLabel}`,
    sub: `${hm(a)} ${fromLabel} (${dayText(a)}) · ${toName === "here" ? gapText(-diff, fromName === "here" ? "it" : fromName) : gapText(diff, toName, fromName === "here" ? "you" : fromName)}`,
    copy: hm(b),
    line: `${hm(a)} ${fromLabel} = ${hm(b)}${nextDay} ${toLabel}`,
  };
}
