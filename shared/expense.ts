/* A quick expense from the launcher and ⌘K (PLAN.md §28; DOM- and Node-free, tests in tests/expense.test.ts): what's
   typed ("spent 45 coffee", "paid $12 lunch", "₪45 coffee") and a guess at its category from earlier expenses and
   keywords. Finance itself (src/finance/quick.ts) adds it. */

export type ExpenseCurrency = "ILS" | "USD";
export interface ExpenseQuery { amount: number; currency: ExpenseCurrency; note: string }

const VERBS = /^(?:spent|spend|paid|pay|expense|bought|cost|הוצאה|שילמתי|קניתי)\s+/i;
const CUR = (s: string): ExpenseCurrency | undefined => {
  const t = s.trim().toLowerCase();
  if (["₪", "ils", "nis", "shekel", "shekels", "ש\"ח", "ש״ח", "שח", "שקל", "שקלים"].includes(t)) return "ILS";
  if (["$", "usd", "dollar", "dollars", "דולר"].includes(t)) return "USD";
  return undefined;
};

/** An amount as typed: "1,234.50", "12 345", "₪1,000", "12,50" and "1.234,50" (a comma before the last one or two digits
    is the decimal point). NaN when it isn't one. */
export function typedAmount(raw: string): number {
  const t = raw.replace(/[^\d.,-]/g, "");
  const dec = /^(.*),(\d{1,2})$/.exec(t);
  const s = dec ? `${dec[1].replace(/[.,]/g, "")}.${dec[2]}` : t.replace(/,/g, "");
  return /\d/.test(s) ? Number(s) : NaN;
}

/** "spent 45 coffee", "paid $12.50 for lunch", "expense 120 ils electricity", "₪45 coffee", "45₪ coffee". */
export function expenseQuery(q: string): ExpenseQuery | null {
  let s = q.trim();
  const verb = VERBS.exec(s);
  if (verb) s = s.slice(verb[0].length);
  // a currency before the amount
  let currency: ExpenseCurrency | undefined;
  const pre = /^(₪|\$|ils|nis|usd)\s*/i.exec(s);
  if (pre) { currency = CUR(pre[1]); s = s.slice(pre[0].length); }
  const num = /^(\d{1,3}(?:,\d{3})+|\d+)(?:[.,](\d{1,2}))?(?![\d.]|,\d)/.exec(s);
  if (!num) return null;
  const amount = Number(num[1].replace(/,/g, "") + (num[2] ? "." + num[2] : ""));
  if (!(amount > 0)) return null;
  s = s.slice(num[0].length);
  // a currency after it: "45₪", "12 usd", "45 shekels"
  const post = /^\s*(₪|\$|ils|nis|usd|shekels?|dollars?|ש"ח|ש״ח|שח|שקלים|שקל|דולר)(?=\s|$)/i.exec(s);
  if (post) { currency ??= CUR(post[1]); s = s.slice(post[0].length); }
  // "100 usd in ils" is a conversion (shared/calc.ts), not an expense
  if (!verb && /^\s*(?:in|to|into|=|->|→)\s/i.test(s)) return null;
  const note = s.trim().replace(/^(?:on|for|at|in|על|ב)\s+/i, "").trim();
  // without a verb, it takes a currency sign and something it was for ("₪45 coffee"), so "$12" stays a conversion
  if (!verb && (!pre && !post || !note)) return null;
  return { amount, currency: currency ?? "ILS", note };
}

// ── the category ────────────────────────────────────────────────────────────

export interface ExpCategory { id: string; name: string; emoji?: string }
export interface PastExpense { note: string; categoryId: string }

/** Words that point to one of Finance's starter categories (src/finance/seed.ts ids). */
const KEYWORDS: [string, string[]][] = [
  ["c-eating", ["coffee", "cafe", "café", "lunch", "dinner", "breakfast", "restaurant", "pizza", "burger", "sushi", "falafel", "shawarma", "wolt", "10bis", "cibus", "takeaway", "bar", "beer", "קפה", "מסעדה", "ארוחה", "פיצה", "וולט", "תן ביס"]],
  ["c-groceries", ["supermarket", "groceries", "grocery", "shufersal", "rami levy", "victory", "yohananof", "osher ad", "market", "vegetables", "fruit", "סופר", "שופרסל", "רמי לוי", "מכולת", "ירקות"]],
  ["c-transport", ["fuel", "gas", "petrol", "taxi", "uber", "gett", "bus", "train", "rav kav", "parking", "car", "toll", "pango", "דלק", "מונית", "אוטובוס", "רכבת", "חניה", "רב קו"]],
  ["c-bills", ["electricity", "water", "internet", "arnona", "bill", "phone bill", "gas bill", "vaad", "חשמל", "מים", "ארנונה", "אינטרנט", "ועד בית"]],
  ["c-health", ["doctor", "pharmacy", "medicine", "dentist", "clinic", "therapy", "vitamins", "supplements", "super-pharm", "רופא", "תרופות", "רופא שיניים", "סופר פארם", "בית מרקחת"]],
  ["c-insurance", ["insurance", "ביטוח"]],
  ["c-subs", ["subscription", "netflix", "spotify", "youtube premium", "icloud", "apple one", "chatgpt", "claude", "patreon", "מנוי"]],
  ["c-travel", ["flight", "hotel", "airbnb", "booking", "trip", "vacation", "טיסה", "מלון", "חופשה"]],
  ["c-gifts", ["gift", "present", "donation", "charity", "מתנה", "תרומה"]],
  ["c-education", ["book", "books", "course", "udemy", "class", "lesson", "tuition", "ספר", "קורס", "שיעור"]],
  ["c-fun", ["movie", "cinema", "concert", "show", "game", "games", "steam", "theatre", "theater", "סרט", "הופעה", "קולנוע"]],
  ["c-shopping", ["clothes", "shoes", "amazon", "aliexpress", "ikea", "shirt", "electronics", "בגדים", "נעליים"]],
  ["c-housing", ["rent", "mortgage", "repair", "plumber", "furniture", "שכירות", "משכנתא"]],
];

const HEB = /[א-ת]/;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A keyword as a whole word: English with a plural "s", Hebrew of 4+ letters after up to two prefix letters ("בסופר";
    not shorter ones, where "מספר" would be "ספר"). */
const KEYWORD_RES: [string, string, RegExp][] = KEYWORDS.flatMap(([id, words]) => words.map((w): [string, string, RegExp] => [
  id, w, HEB.test(w)
    ? new RegExp(`(?:^|[^\\p{L}])${w.length >= 4 ? "[בהולמשכ]{0,2}" : ""}${esc(w)}(?![\\p{L}])`, "u")
    : new RegExp(`(?:^|[^\\p{L}\\d])${esc(w)}s?(?![\\p{L}\\d])`, "u"),
]));

/** The category of the longest keyword in `n` ("סופר פארם" is the pharmacy, not "סופר"; "gas bill" a bill, not fuel). */
function keywordCategory(n: string, ids: Set<string>): string | undefined {
  let best: { id: string; len: number } | undefined;
  for (const [id, w, re] of KEYWORD_RES) {
    if (ids.has(id) && w.length > (best?.len ?? 0) && re.test(n)) best = { id, len: w.length };
  }
  return best?.id;
}

const fold = (s: string) => s.toLowerCase().replace(/[֑-ׇ]/g, "").replace(/\s+/g, " ").trim();
const firstWord = (s: string) => fold(s).split(" ")[0] ?? "";

/** The category for `note`: the last expense with the same note, else one starting with its first word, else a
    keyword, else a category whose name is in it, else Other. `past` is newest first. */
export function guessCategory(note: string, cats: ExpCategory[], past: PastExpense[]): string | undefined {
  const ids = new Set(cats.map((c) => c.id));
  const n = fold(note);
  const other = ids.has("c-expense-other") ? "c-expense-other" : cats[cats.length - 1]?.id;
  if (!n) return other;
  const same = past.find((p) => fold(p.note) === n && ids.has(p.categoryId));
  if (same) return same.categoryId;
  const fw = firstWord(n);
  const like = fw.length >= 3 ? past.find((p) => firstWord(p.note) === fw && ids.has(p.categoryId)) : undefined;
  if (like) return like.categoryId;
  const kw = keywordCategory(n, ids);
  if (kw) return kw;
  const padded = ` ${n} `;
  const named = cats.find((c) => fold(c.name).split(/[\s&,]+/).some((w) => w.length >= 3 && padded.includes(` ${w} `)));
  return named?.id ?? other;
}
