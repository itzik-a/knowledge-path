/* The period a page is about (PLAN.md §5, the History timeline): `period:` in its frontmatter, on a saved link, a note
   or a topic. Not when it was published (`year:`), but the years it covers. DOM- and Node-free.

     period: 1789–1799           a range (an en dash, a hyphen, "to")
     period: 27 BC–476           BC on either side; "427–347 BC" is BC on both
     period: 1914                one year
     period: 5th century BC      a century ("5th–3rd century BC" a run of them)
     period: 1960s               a decade ("1800s" is the century)
     period: c. 1450             "c.", "ca.", "about" are read and ignored
     period: 1948–present        "present", "today" or "now" is this year

   Years are numbers, BC negative (-427 is 427 BC), as people's `born:` / `died:` (shared/people.ts). There's no
   year 0. */
import { lifeDateOf, yearText } from "./people.ts";

export interface Period {
  start: number;
  end: number;
  /** as written */
  text: string;
}

interface Side { start: number; end: number; era?: "bc" | "ad"; century?: number; decade?: number }

const ERA = /\s*(bc|bce|b\.c\.|b\.c\.e\.|ad|ce|a\.d\.)$/i;
const ABOUT = /^(c\.|ca\.|circa|about|around|approx\.?)\s*/i;

/** The years of the nth century: AD 1st = 1–100, 1st BC = 100–1 BC. */
const century = (n: number, bc: boolean): [number, number] => (bc ? [-n * 100, -((n - 1) * 100 + 1)] : [(n - 1) * 100 + 1, n * 100]);

/** One side of a range, or the whole: a year, a century or a decade, with its era if it says. */
function side(raw: string): Side | undefined {
  let s = raw.trim().replace(ABOUT, "").replace(/\.$/, "").trim();
  const e = ERA.exec(s);
  const ad = !e && /^(ad|a\.d\.)\s+/i.exec(s); // "AD 476"
  const era = e ? (/^(b|bc|bce)/i.test(e[1].replace(/\./g, "")) ? "bc" : "ad") : ad ? "ad" : undefined;
  if (e) s = s.slice(0, e.index).trim();
  else if (ad) s = s.slice(ad[0].length).trim();
  const c = /^(\d{1,2})(?:st|nd|rd|th)?(?:\s+(?:century|centuries|c\.?))?$/i.exec(s);
  if (c && /century|centuries|c\.?$|st|nd|rd|th/i.test(s)) {
    const n = Number(c[1]);
    if (!n) return undefined;
    const [a, b] = century(n, era === "bc");
    return { start: a, end: b, era, century: n };
  }
  const d = /^(\d{2,4})0s$/.exec(s);
  if (d) {
    const y = Number(d[1] + "0");
    const span = /00s$/.test(s) ? 100 : 10;
    if (era === "bc") return { start: -(y + span - 1), end: -y || -1, era, decade: y };
    return { start: y || 1, end: y + span - 1, era, decade: y };
  }
  const l = lifeDateOf(era === "bc" ? `${s} BC` : s);
  if (!l) return undefined;
  return { start: l.year, end: l.year, era: era ?? (l.year < 0 ? "bc" : undefined) };
}

/** A side read as BC after all (its other side said BC and it said nothing). */
function asBc(x: Side): Side {
  if (x.century) { const [a, b] = century(x.century, true); return { start: a, end: b, era: "bc", century: x.century }; }
  if (x.decade != null) { const span = x.end - x.start + 1; return { start: -(x.decade + span - 1), end: -x.decade || -1, era: "bc" }; }
  return { start: -x.start, end: -x.end, era: "bc" };
}

const RANGE = /\s*(?:–|—|\s+to\s+|(?<=\S)\s*-\s*(?=\d))\s*/i;

/** `period:` as written → its years, or undefined when it isn't one this can read. */
export function periodOf(v: unknown): Period | undefined {
  if (typeof v === "number") return Number.isFinite(v) && Math.trunc(v) !== 0 ? { start: Math.trunc(v), end: Math.trunc(v), text: yearText(Math.trunc(v)) } : undefined;
  if (v instanceof Date) return isNaN(v.getTime()) ? undefined : { start: v.getUTCFullYear(), end: v.getUTCFullYear(), text: String(v.getUTCFullYear()) };
  if (typeof v !== "string" || !v.trim()) return undefined;
  const text = v.trim().replace(/\s+/g, " ");
  const whole = /^-?\d{1,4}-\d{2}-\d{2}$/.test(text) ? side(text) : undefined; // a full date is one day, not a range
  if (whole) return { start: whole.start, end: whole.end, text };
  const m = RANGE.exec(text);
  if (!m || m.index === 0) {
    const one = side(text);
    return one ? { start: one.start, end: one.end, text } : undefined;
  }
  let a = side(text.slice(0, m.index));
  const right = text.slice(m.index + m[0].length).trim();
  const now = new Date().getFullYear();
  let b = /^(present|today|now)$/i.test(right) ? { start: now, end: now } as Side : side(right);
  if (!a || !b) return undefined;
  // "1914–18", "1878–9", "1998–02": the end written short is in the start's century (or the next, when that's earlier)
  const short = /^\d{1,2}$/.exec(right);
  if (short && !b.era && !a.century && a.decade == null && a.start >= 100) {
    const mod = 10 ** short[0].length;
    let y = a.start - (a.start % mod) + Number(short[0]);
    if (y < a.start) y += mod;
    b = { start: y, end: y };
  }
  // "427–347 BC", "5th–3rd century BC": the era written once at the end is both sides'
  if (b.era === "bc" && !a.era && a.start > 0) a = asBc(a);
  // "5th–3rd century": the first side is a bare number that means a century too
  if (b.century && !a.century && /^\s*\d{1,2}(st|nd|rd|th)?\s*$/i.test(text.slice(0, m.index).replace(ABOUT, ""))) {
    const n = Number(/\d+/.exec(text.slice(0, m.index))![0]);
    const [s, e] = century(n, b.era === "bc");
    a = { start: s, end: e, century: n, era: b.era };
  }
  if (a.start > b.end) [a, b] = [b, a];
  return { start: a.start, end: Math.max(a.end, b.end), text };
}

/** The years as a line: "1789–1799", "427–347 BC", "27 BC–476", "1914". */
export function periodYears(p: Pick<Period, "start" | "end">): string {
  if (p.start === p.end) return yearText(p.start);
  return p.start < 0 && p.end < 0 ? `${-p.start}–${-p.end} BC` : `${yearText(p.start)}–${yearText(p.end)}`;
}

/** As a page shows it: the years, with "present" kept when it was written ("1500–present"). */
export function periodLabel(p: Period): string {
  return p.start !== p.end && /\b(present|today|now)$/i.test(p.text) ? `${yearText(p.start)}–present` : periodYears(p);
}

/** How long: "10 years", "a year", "about 500 years" (no year 0 between BC and AD). */
export function periodLength(p: Pick<Period, "start" | "end">): string {
  const n = p.end - p.start + 1 - (p.start < 0 && p.end > 0 ? 1 : 0);
  if (n <= 1) return "a year";
  return n >= 200 ? `about ${Math.round(n / 50) * 50} years` : `${n} years`;
}
