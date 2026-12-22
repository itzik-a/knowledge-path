/* Wikipedia in the word drawer (PLAN.md §47): its REST API's page summary, no key, open to browsers (CORS), only the
   word sent. DOM- and Node-free; fetching is src/lib/wikipedia.ts. */

export interface WikiSummary {
  /** the article's title (a redirect followed: "walls" → "Wall") */
  title: string;
  /** Wikidata's short description ("Scottish poet", "human-made pile of stones") */
  description?: string;
  /** the first paragraph or so, as plain text */
  extract: string;
  /** a disambiguation page: the word has several articles */
  several: boolean;
  /** the article's page */
  url: string;
  /** a small picture's address (upload.wikimedia.org), when the article has one */
  thumb?: string;
  /** the wiki's language code */
  lang: string;
  rtl: boolean;
}

/** A Wikipedia language code for a language code (Google's "iw" is Hebrew, "zh-CN" is zh). */
export function wikiLang(code: string | undefined): string {
  const c = (code ?? "en").toLowerCase().split(/[-_]/)[0];
  return c === "iw" ? "he" : c === "jw" ? "jv" : /^[a-z]{2,3}$/.test(c) ? c : "en";
}

const titlePart = (title: string) => encodeURIComponent(title.trim().replace(/ /g, "_"));
export const wikipediaApi = (lang: string, title: string) => `https://${wikiLang(lang)}.wikipedia.org/api/rest_v1/page/summary/${titlePart(title)}?redirect=true`;
export const wikipediaPage = (lang: string, title: string) => `https://${wikiLang(lang)}.wikipedia.org/wiki/${titlePart(title)}`;

/** The summary from the API's answer, or null when there's no article to show (missing, the main page, no text). */
export function readWikiSummary(j: unknown, lang: string): WikiSummary | null {
  if (!j || typeof j !== "object") return null;
  const o = j as {
    type?: string; title?: string; description?: string; extract?: string; dir?: string; lang?: string;
    content_urls?: { desktop?: { page?: string } }; thumbnail?: { source?: string };
  };
  if (!o.title || o.type === "mainpage" || o.type === "no-extract" || /not_found/.test(o.type ?? "")) return null;
  const several = o.type === "disambiguation";
  const extract = (o.extract ?? "").replace(/\s+/g, " ").trim();
  if (!extract && !several) return null;
  const l = wikiLang(o.lang ?? lang);
  const thumb = o.thumbnail?.source && /^https:\/\/upload\.wikimedia\.org\//.test(o.thumbnail.source) ? o.thumbnail.source : undefined;
  return {
    title: o.title, description: o.description?.trim() || undefined, extract, several,
    url: o.content_urls?.desktop?.page && /^https:\/\/[a-z-]+\.wikipedia\.org\//.test(o.content_urls.desktop.page) ? o.content_urls.desktop.page : wikipediaPage(l, o.title),
    thumb, lang: l, rtl: o.dir === "rtl",
  };
}

/** The wikis to ask, in order: the word's language (Google's, else the book's), then English for a word in Latin
    letters. */
export function wikisFor(word: string, lang: string | undefined): string[] {
  const first = wikiLang(lang);
  const out = [first];
  if (first !== "en" && /^[\p{Script=Latin}\d'’ -]+$/u.test(word)) out.push("en");
  return out;
}

/** Whether a selected word looks like a name (Wikipedia's kind of word rather than a dictionary's): a capital
    first letter in a script that has capitals. */
export const looksLikeName = (word: string) => /^\p{Lu}/u.test(word) && word !== word.toUpperCase();
