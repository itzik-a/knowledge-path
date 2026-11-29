import { describe, expect, it } from "vitest";
import { addShow, addShows, importPlan, mergeAnime, moveShow, parseAnime, parseMalXml, parseShowText, removeShow, reorderShow, showLine, showsIn, statusFrom, updateShow } from "../shared/anime.ts";
import { merge3 } from "../src/lib/vaultsync.ts";
import { kindOf } from "../shared/vault.ts";

const NOTE = `## Watching
- [Frieren: Beyond Journey's End](https://anilist.co/anime/154587) · 14/28
- [Dandadan](https://anilist.co/anime/171018) · 3/12 — the dub is better

## Want to watch
- [Vinland Saga](https://anilist.co/anime/101348)
- Mushishi

## Watched
- [Cowboy Bebop](https://anilist.co/anime/1) · 26/26 · ★ 9 · 2026-11-20
`;

describe("the anime list", () => {
  it("is a note at the top of the vault", () => {
    expect(kindOf("Anime.md")).toBe("note");
  });

  it("reads the three sections and every part of a line", () => {
    const l = parseAnime(NOTE);
    expect(showsIn(l, "watching").map((s) => s.title)).toEqual(["Frieren: Beyond Journey's End", "Dandadan"]);
    expect(showsIn(l, "want").map((s) => s.title)).toEqual(["Vinland Saga", "Mushishi"]);
    const [f, d] = l.shows;
    expect(f).toMatchObject({ id: 154587, watched: 14, total: 28, link: "md", key: "al:154587" });
    expect(d.note).toBe("the dub is better");
    expect(l.shows[3]).toMatchObject({ title: "Mushishi", link: "plain", key: "t:mushishi" });
    expect(l.shows[3].watched).toBeUndefined();
    expect(showsIn(l, "watched")[0]).toMatchObject({ rating: 9, date: "2026-11-20", watched: 26, total: 26 });
    expect(l.other).toBe("");
  });

  it("is lenient: parts in any order, no total, wiki links, Hebrew, unknown parts kept", () => {
    expect(parseShowText("Mushishi · ★ 8 · 3/? · rewatch", "watching")).toMatchObject({ title: "Mushishi", rating: 8, watched: 3, total: undefined, extra: ["rewatch"] });
    expect(parseShowText("[[Frieren]] · 2/28", "watching")).toMatchObject({ title: "Frieren", link: "wiki", watched: 2 });
    expect(parseShowText("[[Notes/Frieren|Frieren]] — great", "watching")).toMatchObject({ title: "Frieren", note: "great" });
    expect(parseShowText("מסע אל הבלתי נודע · 1/12", "watching")).toMatchObject({ title: "מסע אל הבלתי נודע", watched: 1, total: 12 });
    expect(parseShowText("Some show — notes · with a dot", "want")).toMatchObject({ title: "Some show", note: "notes · with a dot" });
    // written back as it was
    const s = parseShowText("[Re:Zero \\[Director's Cut\\]](https://anilist.co/anime/21355) · 5/25 · ★ 7 · rewatch — hmm", "watching")!;
    expect(s.title).toBe("Re:Zero [Director's Cut]");
    expect(showLine(s)).toBe("- [Re:Zero \\[Director's Cut\\]](https://anilist.co/anime/21355) · 5/25 · ★ 7 · rewatch — hmm");
  });

  it("reads other names for the sections and keeps other text", () => {
    const l = parseAnime("Intro line\n\n## Plan to watch\n- A\n\n## Completed\n- B · ★ 7\n\n## Ideas\n- not a show\n");
    expect(showsIn(l, "want").map((s) => s.title)).toEqual(["A"]);
    expect(showsIn(l, "watched").map((s) => s.title)).toEqual(["B"]);
    expect(l.other).toBe("Intro line\n\n## Ideas\n- not a show");
  });

  it("adds shows: Watched first, the others last, sections made in order", () => {
    let b = addShow("", { title: "Bocchi the Rock!", id: 130003, total: 12 }, "want");
    expect(b).toBe("## Want to watch\n- [Bocchi the Rock!](https://anilist.co/anime/130003)\n");
    b = addShow(b, { title: "Frieren", id: 154587, watched: 0, total: 28 }, "watching");
    expect(b).toBe("## Watching\n- [Frieren](https://anilist.co/anime/154587) · 0/28\n\n## Want to watch\n- [Bocchi the Rock!](https://anilist.co/anime/130003)\n");
    b = addShow(b, { title: "Mushishi" }, "want");
    b = addShow(b, { title: "Bebop", date: "2026-01-01" }, "watched");
    b = addShow(b, { title: "Monster", date: "2026-02-01" }, "watched");
    expect(showsIn(parseAnime(b), "watched").map((s) => s.title)).toEqual(["Monster", "Bebop"]);
    expect(showsIn(parseAnime(b), "want").map((s) => s.title)).toEqual(["Bocchi the Rock!", "Mushishi"]);
    // the same show again: nothing
    expect(addShow(b, { title: "Frieren again", id: 154587 }, "want")).toBe(b);
    expect(addShow(b, { title: "mushishi" }, "watching")).toBe(b);
  });

  it("adds a batch in its order", () => {
    const b = addShows(NOTE, [
      { show: { title: "Monster", date: "2026-11-25" }, status: "watched" },
      { show: { title: "Bebop again", id: 1 }, status: "watched" },
      { show: { title: "Ping Pong", date: "2026-11-21" }, status: "watched" },
      { show: { title: "Mononoke" }, status: "want" },
    ]);
    expect(showsIn(parseAnime(b), "watched").map((s) => s.title)).toEqual(["Monster", "Ping Pong", "Cowboy Bebop"]);
    expect(showsIn(parseAnime(b), "want").map((s) => s.title)).toEqual(["Vinland Saga", "Mushishi", "Mononoke"]);
  });

  it("edits, moves, reorders and removes", () => {
    const l = parseAnime(NOTE);
    const dan = l.shows[1];
    let b = updateShow(NOTE, dan.line, { watched: 4 }, dan.key);
    expect(b).toContain("- [Dandadan](https://anilist.co/anime/171018) · 4/12 — the dub is better");
    b = updateShow(b, dan.line, { note: "" });
    expect(b).toContain("- [Dandadan](https://anilist.co/anime/171018) · 4/12\n");
    // the wrong key (the list changed under it): nothing
    expect(updateShow(b, dan.line, { watched: 9 }, "al:1")).toBe(b);
    const moved = moveShow(b, dan.line, "watched", { watched: 12, rating: 8, date: "2026-11-29" });
    const w = showsIn(parseAnime(moved), "watched");
    expect(w.map((s) => s.title)).toEqual(["Dandadan", "Cowboy Bebop"]);
    expect(moved).toContain("## Watched\n- [Dandadan](https://anilist.co/anime/171018) · 12/12 · ★ 8 · 2026-11-29\n- [Cowboy Bebop]");
    expect(moved).toContain("- [Frieren: Beyond Journey's End](https://anilist.co/anime/154587) · 14/28\n\n## Want to watch");
    // start a show: to the end of Watching
    const mush = parseAnime(moved).shows.find((s) => s.title === "Mushishi")!;
    const started = moveShow(moved, mush.line, "watching", { watched: 0 });
    expect(showsIn(parseAnime(started), "watching").map((s) => s.title)).toEqual(["Frieren: Beyond Journey's End", "Mushishi"]);
    expect(showsIn(parseAnime(started), "want").map((s) => s.title)).toEqual(["Vinland Saga"]);
    // reorder: Mushishi first
    const m2 = parseAnime(NOTE).shows.find((s) => s.title === "Mushishi")!;
    expect(showsIn(parseAnime(reorderShow(NOTE, m2.line, 0)), "want").map((s) => s.title)).toEqual(["Mushishi", "Vinland Saga"]);
    expect(showsIn(parseAnime(removeShow(NOTE, m2.line)), "want").map((s) => s.title)).toEqual(["Vinland Saga"]);
  });

  it("links a typed show to AniList and back", () => {
    const m = parseAnime(NOTE).shows.find((s) => s.title === "Mushishi")!;
    const b = updateShow(NOTE, m.line, { id: 457, total: 26 });
    expect(b).toContain("- [Mushishi](https://anilist.co/anime/457)\n");
    const again = parseAnime(b).shows.find((s) => s.title === "Mushishi")!;
    expect(again.key).toBe("al:457");
  });
});

describe("merging the anime list", () => {
  it("+1 on two devices keeps the higher count instead of a conflict", () => {
    const mine = NOTE.replace("· 14/28", "· 15/28");
    const theirs = NOTE.replace("· 14/28", "· 16/28");
    expect(merge3(NOTE, mine, theirs)).toBeNull();
    expect(mergeAnime(NOTE, mine, theirs)).toBe(theirs);
    expect(mergeAnime(NOTE, theirs, mine)).toBe(theirs);
  });

  it("keeps each side's changes to different shows, adds and removals", () => {
    // mine: Frieren +1, Mushishi removed, a new show; theirs: Dandadan finished (moved), Frieren unchanged, another new one
    const mine = addShow(NOTE.replace("· 14/28", "· 15/28").replace("- Mushishi\n", ""), { title: "Monster" }, "want");
    const dan = parseAnime(NOTE).shows[1];
    const theirs = addShow(moveShow(NOTE, dan.line, "watched", { watched: 12, date: "2026-11-29" }), { title: "Ping Pong" }, "want");
    const m = parseAnime(mergeAnime(NOTE, mine, theirs));
    expect(showsIn(m, "watching").map((s) => `${s.title} ${s.watched}`)).toEqual(["Frieren: Beyond Journey's End 15"]);
    expect(showsIn(m, "want").map((s) => s.title)).toEqual(["Vinland Saga", "Monster", "Ping Pong"]);
    expect(showsIn(m, "watched").map((s) => s.title)).toEqual(["Dandadan", "Cowboy Bebop"]);
  });

  it("an edit on one side beats a removal on the other", () => {
    const m = parseAnime(NOTE).shows.find((s) => s.title === "Mushishi")!;
    const mine = removeShow(NOTE, m.line);
    const theirs = updateShow(NOTE, m.line, { note: "a friend's pick" });
    expect(showsIn(parseAnime(mergeAnime(NOTE, mine, theirs)), "want").map((s) => s.note ?? s.title)).toEqual(["Vinland Saga", "a friend's pick"]);
  });
});

describe("imports", () => {
  it("reads MAL's XML export", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" ?>
<myanimelist>
  <myinfo><user_name>x</user_name></myinfo>
  <anime>
    <series_animedb_id>1</series_animedb_id>
    <series_title><![CDATA[Cowboy Bebop]]></series_title>
    <series_type>TV</series_type>
    <series_episodes>26</series_episodes>
    <my_watched_episodes>26</my_watched_episodes>
    <my_finish_date>2026-11-20</my_finish_date>
    <my_score>9</my_score>
    <my_status>Completed</my_status>
  </anime>
  <anime>
    <series_animedb_id>457</series_animedb_id>
    <series_title>Mushi-shi &amp; Friends</series_title>
    <series_episodes>0</series_episodes>
    <my_watched_episodes>0</my_watched_episodes>
    <my_finish_date>0000-00-00</my_finish_date>
    <my_score>0</my_score>
    <my_status>Plan to Watch</my_status>
  </anime>
</myanimelist>`;
    expect(parseMalXml(xml)).toEqual([
      { malId: 1, title: "Cowboy Bebop", status: "Completed", watched: 26, total: 26, score: 9, finished: "2026-11-20", type: "TV" },
      { malId: 457, title: "Mushi-shi & Friends", status: "Plan to Watch", watched: 0, total: undefined, score: undefined, finished: undefined, type: undefined },
    ]);
  });

  it("plans an import: statuses, what's already here, dropped, Watched newest first", () => {
    const list = parseAnime(NOTE);
    const plan = importPlan(list, [
      { status: "CURRENT", title: "Frieren", id: 154587, progress: 20, total: 28 },                // here by id
      { status: "PLANNING", title: "Mushi-Shi", altTitles: ["Mushishi"], id: 457, progress: 0 },    // here by title
      { status: "COMPLETED", title: "Monster", id: 19, progress: 0, total: 74, score: 9, date: "2026-01-02" },
      { status: "COMPLETED", title: "Ping Pong", id: 20, progress: 11, total: 11, date: "2026-03-01" },
      { status: "COMPLETED", title: "Akira", progress: 1 },
      { status: "PAUSED", title: "One Piece", id: 21, progress: 400 },
      { status: "PLANNING", title: "Mononoke", progress: 0 },
      { status: "DROPPED", title: "Bad show", progress: 2 },
      { status: "PLANNING", title: "Mononoke", progress: 0 },                                       // twice in the import
    ]);
    expect(plan.have).toBe(3);
    expect(plan.left).toBe(1);
    expect(plan.dropped).toBe(1);
    expect(plan.counts).toEqual({ watching: 1, want: 1, watched: 3 });
    expect(plan.add.map((x) => `${x.status}:${x.show.title}`)).toEqual(["watching:One Piece", "want:Mononoke", "watched:Ping Pong", "watched:Monster", "watched:Akira"]);
    expect(plan.add.find((x) => x.show.title === "Monster")!.show).toMatchObject({ watched: 74, rating: 9, date: "2026-01-02", id: 19 });
    expect(plan.add.find((x) => x.show.title === "Mononoke")!.show.watched).toBeUndefined();
    const withDropped = importPlan(list, [{ status: "DROPPED", title: "Bad show", progress: 2 }], true);
    expect(withDropped.add.map((x) => x.status)).toEqual(["watched"]);
    // into the note, in that order
    const b = addShows(NOTE, plan.add);
    expect(showsIn(parseAnime(b), "watched").map((s) => s.title)).toEqual(["Ping Pong", "Monster", "Akira", "Cowboy Bebop"]);
  });

  it("maps statuses to the three", () => {
    expect(statusFrom("Watching")).toBe("watching");
    expect(statusFrom("CURRENT")).toBe("watching");
    expect(statusFrom("REPEATING")).toBe("watching");
    expect(statusFrom("On-Hold")).toBe("watching");
    expect(statusFrom("PAUSED")).toBe("watching");
    expect(statusFrom("Plan to Watch")).toBe("want");
    expect(statusFrom("PLANNING")).toBe("want");
    expect(statusFrom("Completed")).toBe("watched");
    expect(statusFrom("DROPPED")).toBeUndefined();
    expect(statusFrom("Dropped", true)).toBe("watched");
  });
});
