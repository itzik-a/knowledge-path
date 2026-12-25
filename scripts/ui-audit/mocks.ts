/* Made-up answers for the few web APIs a screen needs (everything else fails as if offline): Wiktionary's
   definitions for the word view (PLAN.md §27), frankfurter.dev's rates for the launcher's currency answers (§28) and
   Google's voice lists (§29), Photon's place search (§34), and for the word drawer (§45) Google Translate and
   Claude's "In this sentence".
   Shaped like the real ones, trimmed. */

const a = (w: string) => `<a rel="mw:WikiLink" href="/wiki/${w}" title="${w}">${w}</a>`;

const WIKTIONARY: Record<string, unknown> = {
  gato: {
    pt: [
      { partOfSpeech: "Noun", language: "Portuguese", definitions: [
        { definition: `${a("cat")} (${a("domestic cat")}: <i>Felis silvestris catus</i>)`, parsedExamples: [{ example: "O <b>gato</b> dorme no sofá.", translation: "The <b>cat</b> sleeps on the sofa." }] },
        { definition: `<span class="usage-label-sense"></span> ${a("feline")}, ${a("felid")}` },
        { definition: `(<i>slang</i>) a good-looking man` },
      ] },
      { partOfSpeech: "Adjective", language: "Portuguese", definitions: [{ definition: "physically attractive", parsedExamples: [{ example: "Ela é muito <b>gata</b>.", translation: "She is very <b>beautiful</b>." }] }] },
    ],
    es: [{ partOfSpeech: "Noun", language: "Spanish", definitions: [{ definition: `${a("cat")} (unspecified gender)` }, { definition: `${a("jack")} (device for raising a heavy object)` }] }],
    en: [{ partOfSpeech: "Noun", language: "English", definitions: [{ definition: `(<i>US, regional</i>) ${a("cat")}, ${a("kitty")}` }] }],
    other: [
      { partOfSpeech: "Noun", language: "Haitian Creole", definitions: [{ definition: a("cake") }] },
      { partOfSpeech: "Noun", language: "Galician", definitions: [{ definition: a("cat") }] },
    ],
  },
  skill: {
    en: [
      { partOfSpeech: "Noun", language: "English", definitions: [
        { definition: `Capacity to do something well; ${a("technique")}, ${a("ability")}.`, parsedExamples: [{ example: "Learning a language takes <b>skill</b> and patience." }] },
        { definition: "A particular ability or craft that has been learned." },
        { definition: `(<i>obsolete</i>) ${a("discernment")}; ${a("reason")}.` },
        { definition: "(<i>games</i>) An ability of a character in a role-playing game." },
      ] },
      { partOfSpeech: "Verb", language: "English", definitions: [{ definition: `(<i>obsolete</i>) To ${a("set apart")}; to ${a("separate")}.` }] },
    ],
  },
  kota: {
    pl: [{ partOfSpeech: "Noun", language: "Polish", definitions: [{ definition: `<span class="form-of-definition use-with-mention">genitive/accusative singular of <span class="form-of-definition-link"><i class="Latn mention" lang="pl"><a rel="mw:WikiLink" href="/wiki/kot#Polish" title="kot">kot</a></i></span></span>` }] }],
  },
};

/** Google Text-to-Speech's voice lists (PLAN.md §29), trimmed. */
const GOOGLE_VOICES = [
  { name: "en-US-Chirp3-HD-Leda", languageCodes: ["en-US"], ssmlGender: "FEMALE" },
  { name: "en-US-Chirp3-HD-Charon", languageCodes: ["en-US"], ssmlGender: "MALE" },
  { name: "en-US-Wavenet-F", languageCodes: ["en-US"], ssmlGender: "FEMALE" },
  { name: "he-IL-Chirp3-HD-Achernar", languageCodes: ["he-IL"], ssmlGender: "FEMALE" },
  { name: "he-IL-Wavenet-A", languageCodes: ["he-IL"], ssmlGender: "FEMALE" },
];

/** Photon's place search (PLAN.md §34), trimmed: a few places in Lisbon whatever is typed. */
const PHOTON = { type: "FeatureCollection", features: [
  { type: "Feature", properties: { osm_type: "W", osm_id: 24341353, osm_key: "tourism", osm_value: "attraction", name: "Tower of Belém", street: "Avenida de Brasília", city: "Lisbon", country: "Portugal" }, geometry: { type: "Point", coordinates: [-9.2159288, 38.691586] } },
  { type: "Feature", properties: { osm_type: "N", osm_id: 1, osm_key: "amenity", osm_value: "cafe", name: "Pastéis de Belém", street: "Rua de Belém", housenumber: "84", city: "Lisbon", country: "Portugal" }, geometry: { type: "Point", coordinates: [-9.2032, 38.6975] } },
  { type: "Feature", properties: { osm_type: "N", osm_id: 2, osm_key: "tourism", osm_value: "museum", name: "MAAT – Museum of Art, Architecture and Technology", city: "Lisbon", country: "Portugal" }, geometry: { type: "Point", coordinates: [-9.1945, 38.6957] } },
] };

/** hub-sync's answers (PLAN.md §43): a vault that's set up, two devices, two passkeys, nothing deleted. */
const HUB = "https://hub-sync.knowledge-hub-worker-ia.workers.dev";
const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 17, 9);
const HUB_ANSWERS: Record<string, unknown> = {
  "/auth/state": { setUp: true },
  "/auth/sessions": { sessions: [
    { id: "s1", name: "Mac", created: NOW - 9 * DAY, used: NOW - 60_000, current: true },
    { id: "s2", name: "iPhone", created: NOW - 9 * DAY, used: NOW - 3 * 3_600_000, current: false },
  ] },
  "/auth/passkeys": { passkeys: [
    { id: "k1", name: "Mac", created: NOW - 9 * DAY, used: NOW - 2 * DAY },
    { id: "k2", name: "iPhone", created: NOW - 9 * DAY, used: NOW - 5 * DAY },
  ] },
  "/auth/pair/begin": { code: "K7XQ2-9MPRT", minutes: 10 },
  "/auth/capture": { set: true },
  "/auth/me": { id: "s1", name: "Mac", passkeys: 2 },
  "/v/keys": { wrapped: "mv1:audit" },
  "/v/deleted": { deleted: [] },
  "/v/changes": { seq: 0, changes: [], more: false, epoch: "0" },
  "/inbox": { items: [] },
};

/** Asked for an EPUB of a made-up rsarchive.org book (PLAN.md §54): 997 is being made, 998 is ready, 996 failed. */
function epubFor(url: string) {
  const ga = /GA(\d+)/.exec(url)?.[1] ?? "";
  const job = { id: `e${ga}`, url, title: "The Riddles of Walking, Presented in Outline", state: "making", what: "chapters", done: 12, total: 31, file: null as string | null, size: 0, chapters: 0, missing: 0, error: null as string | null };
  if (ga === "998") Object.assign(job, { state: "ready", what: null, file: "The Riddles of Walking (GA 998).epub", size: 2_998_678, chapters: 31, missing: 1 });
  if (ga === "996") Object.assign(job, { state: "failed", title: null, what: null, error: "HTTP 404 for https://rsarchive.org/Books/GA996/" });
  return JSON.stringify(job);
}

/** Google Translate's made-up answers, by word (anything else comes back as itself). */
const TRANSLATIONS: Record<string, [string, string]> = { skill: ["מיומנות", "en"], walking: ["הליכה", "en"], "שלום": ["Hello", "iw"], library: ["ספרייה", "en"] };

/** Wikipedia's page summaries (the word drawer, PLAN.md §47), made up; other words fail offline. */
const WIKIPEDIA: Record<string, unknown> = {
  skill: { type: "standard", title: "Skill", description: "Learned ability to perform an action", lang: "en", dir: "ltr",
    extract: "A skill is the learned ability to act with determined results with good execution, often within a given amount of time, energy, or both.",
    content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Skill" } } },
  cairn: { type: "standard", title: "Cairn", description: "Human-made pile of stones", lang: "en", dir: "ltr",
    extract: "A cairn is a human-made pile of stones raised for a purpose, usually as a marker or as a burial mound. In modern times cairns are often raised as landmarks on hills and mountain tops, and to mark the way along a path over open ground.",
    content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Cairn" } } },
};

/** A POST the audit may answer: its CORS preflight passes (the POST itself is answered or fails by its body). */
export const preflightOk = (url: string) => url.startsWith("https://translation.googleapis.com/") || url.startsWith("https://api.anthropic.com/") || url.startsWith(HUB + "/");

/** The body for a request the audit answers, else undefined (it fails offline). */
export function mockFor(url: string, post?: string): string | undefined {
  if (url.startsWith("https://translation.googleapis.com/language/translate/v2")) {
    const q = (JSON.parse(post || "{}") as { q?: string }).q ?? "";
    const [text, from] = TRANSLATIONS[q.toLowerCase()] ?? [q, "en"];
    return JSON.stringify({ data: { translations: [{ translatedText: text, detectedSourceLanguage: from }] } });
  }
  // Claude, only for the word drawer's question (other asks still fail offline)
  if (url.startsWith("https://api.anthropic.com/v1/messages") && /Word: “/.test(post ?? "")) {
    return JSON.stringify({ id: "msg_audit", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", stop_sequence: null,
      content: [{ type: "text", text: "1. Here “skill” means an ability that grows with practice: walking slowly is something you learn.\n2. Hebrew: מיומנות" }],
      usage: { input_tokens: 120, output_tokens: 40 } });
  }
  if (url.startsWith(HUB + "/")) {
    const u = new URL(url);
    // asked from the start (serviceVault: is the vault there?), the service has files: a device not switched yet
    // is offered "Use it on this device" (an empty one would be a move to finish)
    if (u.pathname === "/v/changes" && u.search === "?since=0") return JSON.stringify({ seq: 1, changes: [{ id: "audit", ver: 1 }], more: false, epoch: "0" });
    if (u.pathname === "/epubs") return post ? epubFor((JSON.parse(post) as { url: string }).url) : undefined;
    if (/^\/epubs\/\w+\/file$/.test(u.pathname)) return "PK";
    const a = HUB_ANSWERS[u.pathname];
    return a ? JSON.stringify(a) : undefined;
  }
  if (url.startsWith("https://photon.komoot.io/api/")) return JSON.stringify(PHOTON);
  if (url.startsWith("https://photon.komoot.io/reverse")) return JSON.stringify({ type: "FeatureCollection", features: PHOTON.features.slice(0, 1) });
  // the trip map's style: a plain background (no tiles), so the markers and day lines are drawn and checked
  if (url.startsWith("https://tiles.openfreemap.org/styles/")) return JSON.stringify({ version: 8, sources: {}, layers: [{ id: "bg", type: "background", paint: { "background-color": "#e9e6df" } }] });
  const tts = /^https:\/\/texttospeech\.googleapis\.com\/v1\/voices\?languageCode=([\w-]+)/.exec(url);
  if (tts) return JSON.stringify({ voices: GOOGLE_VOICES.filter((v) => v.languageCodes.includes(tts[1])) });
  if (url.startsWith("https://api.frankfurter.dev/v1/latest")) {
    return JSON.stringify({ amount: 1, base: "EUR", date: "2026-12-10", rates: { USD: 1.0512, ILS: 3.8721, GBP: 0.8334, JPY: 162.41, CHF: 0.9402 } });
  }
  const wp = /^https:\/\/en\.wikipedia\.org\/api\/rest_v1\/page\/summary\/([^?#]+)/.exec(url);
  if (wp) { const a = WIKIPEDIA[decodeURIComponent(wp[1]).toLowerCase()]; return a ? JSON.stringify(a) : undefined; }
  const m = /^https:\/\/en\.wiktionary\.org\/api\/rest_v1\/page\/definition\/([^?#]+)/.exec(url);
  if (!m) return undefined;
  const body = WIKTIONARY[decodeURIComponent(m[1])];
  return body ? JSON.stringify(body) : undefined;
}
