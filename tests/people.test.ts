import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc, resolve, type Doc } from "../shared/index.ts";
import { kindOf } from "../shared/vault.ts";
import { ageOf, authorsFor, lifeDateOf, lifeText, nameKey, peopleIn, sourcesOf, splitAuthors, workTopics } from "../shared/people.ts";
import { buildGraph, DEFAULT_SHOW } from "../shared/graph.ts";

const ix = (files: Record<string, string>) => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)] as [string, Doc])));

const vault = ix({
  "Topics/Esotericism.md": "",
  "Topics/Philosophy.md": "",
  "Topics/Philosophy/19th-Century Philosophy.md": "",
  "People/Rudolf Steiner.md": "---\nborn: 1861-02-27\ndied: 1925-03-30\naliases: [Steiner, Dr. Steiner]\nrole: philosopher, esotericist\ntopics:\n  - \"[[Esotericism]]\"\n---\nSee [[HPB]].",
  "People/Helena Blavatsky.md": "---\nborn: 1831\ndied: 1891\naliases:\n  - HPB\n  - Madame Blavatsky\n---\n",
  "People/Plato.md": "---\nborn: -427\ndied: 347 BC\n---\n",
  "People/Émile Durand.md": "---\naliases: [Durand]\n---\n",
  "People/Jean Durand.md": "---\naliases: [Durand]\n---\n",
  "People/Nobody.md": "",
  "Resources/The Philosophy of Freedom.md": "---\ntype: book\nauthor: Rudolf Steiner\ntopics:\n  - \"[[19th-Century Philosophy]]\"\n---\n",
  "Resources/Theosophy.md": "---\ntype: book\nauthor: steiner\n---\n",
  "Resources/Key.md": "---\ntype: book\nauthor: Blavatsky, Helena; Annie Besant\n---\n",
  "Resources/Durand book.md": "---\ntype: book\nauthor: Emile Durand\n---\n",
  "Resources/Clash.md": "---\ntype: book\nauthor: Durand\n---\n",
  "Resources/Madame Blavatsky (Lachman).md": "---\ntype: book\nauthor: Gary Lachman\npeople:\n  - \"[[Helena Blavatsky]]\"\n---\n",
  "Notes/Timeline.md": "Steiner [[Steiner]] and [[Dr. Steiner|the doctor]].",
});

describe("people", () => {
  it("are their own kind in People/", () => {
    expect(kindOf("People/Rudolf Steiner.md")).toBe("person");
    expect(kindOf("People/Sub/Someone.md")).toBe("note");
    expect(vault.docs.get("People/Rudolf Steiner.md")!.person).toMatchObject({ born: { year: 1861, date: "1861-02-27" }, died: { year: 1925 }, aliases: ["Steiner", "Dr. Steiner"], role: "philosopher, esotericist" });
  });

  it("read life dates in the ways people write them", () => {
    expect(lifeDateOf(1861)).toEqual({ year: 1861 });
    expect(lifeDateOf("1861-02-27")).toEqual({ year: 1861, date: "1861-02-27" });
    expect(lifeDateOf(-427)).toEqual({ year: -427 });
    expect(lifeDateOf("427 BC")).toEqual({ year: -427 });
    expect(lifeDateOf("c. 1600")).toEqual({ year: 1600 });
    expect(lifeDateOf("sometime")).toBeUndefined();
    expect(lifeDateOf(new Date("1844-10-15"))).toEqual({ year: 1844, date: "1844-10-15" });
  });

  it("say their life years and age", () => {
    expect(lifeText({ born: { year: 1861 }, died: { year: 1925 } })).toBe("1861–1925");
    expect(lifeText({ born: { year: -427 }, died: { year: -347 } })).toBe("427–347 BC");
    expect(lifeText({ born: { year: -63 }, died: { year: 14 } })).toBe("63 BC–14");
    expect(lifeText({ born: { year: 1944 } })).toBe("born 1944");
    expect(ageOf({ born: { year: 1861, date: "1861-02-27" }, died: { year: 1925, date: "1925-03-30" } })).toBe(64);
    expect(ageOf({ born: { year: 1844, date: "1844-10-15" }, died: { year: 1900, date: "1900-08-25" } })).toBe(55);
    expect(ageOf({ born: { year: -427 }, died: { year: -347 } })).toBe(80);
    expect(ageOf({ born: { year: 1944, date: "1944-12-09" } }, new Date(2026, 10, 28))).toBe(81);
    expect(ageOf({ born: { year: 1600 } }, new Date(2026, 10, 28))).toBeUndefined();
  });

  it("split author fields into names", () => {
    expect(nameKey("Lévi, É.")).toBe("levi e");
    expect(splitAuthors("Itzhak Bentov; Mirtala Bentov").map((p) => p.text)).toEqual(["Itzhak Bentov", "Mirtala Bentov"]);
    expect(splitAuthors("A & B and C").map((p) => p.text)).toEqual(["A", "B", "C"]);
    expect(splitAuthors("Bentov, Itzhak")[0].keys).toContain("itzhak bentov");
    expect(splitAuthors("Hymenaeus Beta (ed.)")[0].text).toBe("Hymenaeus Beta");
    expect(splitAuthors("Plato, Aristotle, Kant").map((p) => p.text)).toEqual(["Plato", "Aristotle", "Kant"]);
    expect(splitAuthors("")).toEqual([]);
  });

  it("find their works by name, alias, accent-free and in multi-author fields", () => {
    const works = (p: string) => (vault.people.works.get(p) ?? []).sort();
    expect(works("People/Rudolf Steiner.md")).toEqual(["Resources/The Philosophy of Freedom.md", "Resources/Theosophy.md"]);
    expect(works("People/Helena Blavatsky.md")).toEqual(["Resources/Key.md"]);
    expect(works("People/Émile Durand.md")).toEqual(["Resources/Durand book.md"]);
    expect(vault.people.authors.get("Resources/Key.md")).toEqual(["People/Helena Blavatsky.md"]);
    expect(authorsFor(vault.people, "Blavatsky, Helena; Annie Besant")).toEqual([{ text: "Blavatsky, Helena", person: "People/Helena Blavatsky.md" }, { text: "Annie Besant", person: undefined }]);
  });

  it("give a name two people claim to neither, and say so on both", () => {
    expect(vault.people.works.get("People/Jean Durand.md")).toBeUndefined();
    expect(vault.people.authors.get("Resources/Clash.md")).toBeUndefined();
    expect(vault.people.clashes.get("People/Jean Durand.md")).toEqual(["durand"]);
    expect(vault.people.clashes.get("People/Émile Durand.md")).toEqual(["durand"]);
    expect(resolve(vault, "Durand")).toBeUndefined();
  });

  it("know links about them (people:)", () => {
    expect(vault.people.about.get("People/Helena Blavatsky.md")).toEqual(["Resources/Madame Blavatsky (Lachman).md"]);
  });

  it("resolve [[links]] to an alias, and backlinks follow", () => {
    expect(resolve(vault, "Steiner")).toBe("People/Rudolf Steiner.md");
    expect(resolve(vault, "hpb")).toBe("People/Helena Blavatsky.md");
    expect(vault.backlinks.get("People/Rudolf Steiner.md")).toEqual(["Notes/Timeline.md"]);
    expect(vault.backlinks.get("People/Helena Blavatsky.md")).toEqual(["People/Rudolf Steiner.md"]);
    // a file's own name wins over someone's alias
    const v = ix({ "Notes/Steiner.md": "", "People/Rudolf Steiner.md": "---\naliases: [Steiner]\n---\n" });
    expect(resolve(v, "Steiner")).toBe("Notes/Steiner.md");
  });

  it("are listed by era, and are in topics through their works", () => {
    expect(vault.people.all.slice(0, 3)).toEqual(["People/Plato.md", "People/Helena Blavatsky.md", "People/Rudolf Steiner.md"]);
    expect(workTopics(vault, "People/Rudolf Steiner.md")).toEqual(["Philosophy/19th-Century Philosophy"]);
    const inPhil = peopleIn(vault, ["Philosophy", "Philosophy/19th-Century Philosophy"]);
    expect(inPhil.map((x) => [x.d.title, x.viaWorks])).toEqual([["Rudolf Steiner", true]]);
    expect(peopleIn(vault, ["Esotericism"]).map((x) => [x.d.title, x.viaWorks])).toEqual([["Rudolf Steiner", false]]);
  });

  it("are joined to their works in the graph", () => {
    const g = buildGraph(vault, { show: DEFAULT_SHOW });
    const pairs = g.edges.map(([a, b]) => [g.nodes[a].id, g.nodes[b].id].sort().join(" — "));
    expect(pairs).toContain("People/Rudolf Steiner.md — Resources/Theosophy.md");
    expect(pairs).toContain("Notes/Timeline.md — People/Rudolf Steiner.md");
    expect(g.nodes.find((n) => n.id === "People/Plato.md")?.kind).toBe("person");
    expect(buildGraph(vault, { show: { ...DEFAULT_SHOW, people: false } }).nodes.some((n) => n.kind === "person")).toBe(false);
  });

  it("list sources not yet in the vault", () => {
    const body = [
      "## Who", "- *Not this*",
      "## Sources",
      "- Lawrence Sutin, [[Do What Thou Wilt]] (2000): the best.",
      "- Richard Kaczynski, *Perdurabo* (2002, revised 2010): detailed.",
      "- Aleister Crowley, [[The Book of the Law]]; *Magick: Liber ABA* (1994).",
      "- [Aleister Crowley](https://en.wikipedia.org/wiki/Aleister_Crowley), Wikipedia.",
      "- Itzhak and Mirtala Bentov, *A Cosmic Book* (1982), revised as *A Brief Tour* (2000).",
      "- **Bold** only",
    ].join("\n");
    expect(sourcesOf(body)).toEqual([
      { line: 4, title: "Perdurabo", author: "Richard Kaczynski", year: "2002", url: undefined },
      { line: 6, title: "Aleister Crowley", author: undefined, year: undefined, url: "https://en.wikipedia.org/wiki/Aleister_Crowley" },
      { line: 7, title: "A Cosmic Book", author: "Itzhak and Mirtala Bentov", year: "1982", url: undefined },
    ]);
  });
});

describe("the timeline's axis", () => {
  it("is linear for lives close together", async () => {
    const { axisOf } = await import("../shared/people.ts");
    const a = axisOf([{ start: 1844, end: 1900 }, { start: 1861, end: 1925 }]);
    expect(a.breaks).toEqual([]);
    expect(a.pos(1844)).toBeGreaterThan(0);
    expect(a.pos(1925)).toBeLessThan(100);
    expect(a.pos(1900) - a.pos(1880)).toBeCloseTo(a.pos(1880) - a.pos(1860), 5);
    expect(a.ticks.every((t, i) => i === 0 || t.at - a.ticks[i - 1].at >= 22)).toBe(true);
  });
  it("squeezes a long empty stretch into a break", async () => {
    const { axisOf } = await import("../shared/people.ts");
    const a = axisOf([{ start: -427, end: -347 }, { start: 1831, end: 1891 }, { start: 1944, end: 2026 }]);
    expect(a.breaks.length).toBe(1);
    // Plato gets real width, not a dot
    expect(a.pos(-347) - a.pos(-427)).toBeGreaterThan(15);
    expect(a.pos(1891) - a.pos(1831)).toBeGreaterThan(15);
    expect(a.pos(-347)).toBeLessThan(a.breaks[0]);
    expect(a.pos(1831)).toBeGreaterThan(a.breaks[0]);
    expect(a.ticks.at(-1)!.year).toBeLessThanOrEqual(2030);
  });
});

describe("a profile from Claude", () => {
  it("fills in only what the note doesn't have", async () => {
    const { profilePatch, withProfile } = await import("../shared/people.ts");
    const p = { born: "1861-02-27", died: "1925", aliases: ["Steiner", "rudolf steiner", "Dr. Steiner"], role: "philosopher", topics: ["Esotericism", "Nope"], body: "Text." };
    const link = (id: string) => (id === "Esotericism" ? "[[Esotericism]]" : undefined);
    expect(profilePatch({}, p, link)).toEqual({ born: "1861-02-27", died: 1925, aliases: ["Steiner", "rudolf steiner", "Dr. Steiner"], role: "philosopher", topics: ["[[Esotericism]]"] });
    expect(profilePatch({ born: 1861, aliases: ["Steiner"], role: "mine", topics: ["[[Philosophy]]"] }, { ...p, aliases: ["steiner", "Dr. Steiner"] }, link))
      .toEqual({ died: 1925, aliases: ["Steiner", "Dr. Steiner"] });
    expect(profilePatch({}, { ...p, born: "427 BC", died: null }, link)).toMatchObject({ born: -427 });
    expect(withProfile("", "## Who\n")).toBe("## Who\n");
    expect(withProfile("My line.\n", "## Who")).toBe("My line.\n\n## Who\n");
  });
});

describe("profile prompt (asked from the device)", () => {
  it("lists topics, saved links with authors and other people, never a locked one or the person themself", async () => {
    const { profileContext, profilePrompt, PROFILE_NOTE_CHARS } = await import("../shared/profile.ts");
    const v = ix({
      "Topics/Philosophy.md": "---\ntype: topic\n---\n",
      "Resources/Ethics.md": "---\nurl: https://x.org\nauthor: Baruch Spinoza\n---\n",
      "People/Baruch Spinoza.md": "---\nborn: 1632\n---\n",
      "People/Hidden.md": "---\nprivate: true\n---\n%%🔐γ abc 🔐%%",
      "People/Descartes.md": "",
    });
    const ctx = profileContext(v, "People/Baruch Spinoza.md");
    expect(ctx).toContain("- Ethics (Baruch Spinoza)");
    expect(ctx).toContain("- Descartes");
    expect(ctx).not.toContain("Hidden");
    expect(ctx).not.toMatch(/People with pages:[\s\S]*Baruch Spinoza/);
    const p = profilePrompt("A <x>", "y".repeat(PROFILE_NOTE_CHARS + 50), ctx);
    expect(p).toContain('<note title="A ‹x›">');
    expect(p.endsWith("Write the profile of A ‹x›.")).toBe(true);
    expect(p).not.toContain("y".repeat(PROFILE_NOTE_CHARS + 1));
  });
});
