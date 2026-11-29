import { describe, expect, it } from "vitest";
import { airedOf, cleanText, infoLine, isStale, titleOf, whenAiring, type AnimeInfo } from "../src/lib/anilist.ts";

const NOW = Date.UTC(2026, 10, 29, 12);
const info = (o: Partial<AnimeInfo> = {}): AnimeInfo => ({ id: 1, title: { romaji: "Sousou no Frieren", english: "Frieren", native: "葬送のフリーレン" }, genres: [], fetched: NOW, ...o });

describe("AniList details", () => {
  it("picks the title to write", () => {
    expect(titleOf(info(), "english")).toBe("Frieren");
    expect(titleOf(info(), "romaji")).toBe("Sousou no Frieren");
    expect(titleOf(info(), "native")).toBe("葬送のフリーレン");
    expect(titleOf(info({ title: { romaji: "Mushishi" } }), "english")).toBe("Mushishi");
  });

  it("counts episodes out", () => {
    expect(airedOf(info({ status: "RELEASING", next: { episode: 15, at: NOW / 1000 + 3600 } }))).toBe(14);
    expect(airedOf(info({ status: "FINISHED", episodes: 28 }))).toBe(28);
    expect(airedOf(info({ status: "NOT_YET_RELEASED" }))).toBeUndefined();
    expect(airedOf(undefined)).toBeUndefined();
  });

  it("knows when a copy is stale", () => {
    const h = 3600_000;
    expect(isStale(info({ status: "FINISHED", fetched: NOW - 3 * 24 * h }), NOW)).toBe(false);
    expect(isStale(info({ status: "FINISHED", fetched: NOW - 8 * 24 * h }), NOW)).toBe(true);
    expect(isStale(info({ status: "RELEASING", fetched: NOW - 13 * h }), NOW)).toBe(true);
    expect(isStale(info({ status: "RELEASING", fetched: NOW - 2 * h, next: { episode: 3, at: (NOW - h) / 1000 } }), NOW)).toBe(true);
    expect(isStale(info({ status: "RELEASING", fetched: NOW - 2 * h, next: { episode: 3, at: (NOW + h) / 1000 } }), NOW)).toBe(false);
  });

  it("cleans the description and writes a line", () => {
    expect(cleanText("A <i>quiet</i> story.<br><br>(Source: Crunchyroll &amp; co)")).toBe("A quiet story.\n\n(Source: Crunchyroll & co)");
    expect(infoLine(info({ format: "TV", season: "FALL", year: 2023, episodes: 28, duration: 24, studio: "Madhouse" }), { studio: true })).toBe("TV · Fall 2023 · 28 episodes × 24 min · Madhouse");
    expect(infoLine(info({ format: "MOVIE", year: 2016, episodes: 1, duration: 106 }))).toBe("Movie · 2016 · 106 min");
  });

  it("says when the next episode airs", () => {
    const now = new Date(2026, 10, 29, 12).getTime();
    expect(whenAiring((now + 20 * 60_000) / 1000, now)).toBe("in 20 min");
    expect(whenAiring(new Date(2026, 10, 29, 18, 30).getTime() / 1000, now)).toBe("today 18:30");
    expect(whenAiring(new Date(2026, 10, 30, 9, 0).getTime() / 1000, now)).toBe("tomorrow 09:00");
    expect(whenAiring(new Date(2026, 11, 2, 9, 0).getTime() / 1000, now)).toBe("in 3 days");
  });
});
