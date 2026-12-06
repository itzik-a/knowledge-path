import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc, type Index } from "../shared/index.ts";
import { exploreContext } from "../shared/explore.ts";
import {
  DEFAULT_PREFS, allKeys, findInLibrary, makeRoadmap, prefsOf, roadmapContext, roadmapPath, roadmapPrompt, stepKey, tidyDraft, type RoadmapDraft,
} from "../shared/roadmap.ts";
import { parseStages, splitFrontmatter } from "../shared/vault.ts";

const files: Record<string, string> = {
  "Topics/Philosophy.md": "---\ndescription: Big questions\n---\nWhy I care.",
  "Topics/Philosophy/Stoicism.md": "",
  "Resources/Meditations.md": "---\ntype: book\nauthor: Marcus Aurelius\ntopics: [\"[[Stoicism]]\"]\nstatus: in-progress\n---\n",
  "Resources/The Republic.md": "---\ntype: book\nauthor: Plato\ntopics: [\"[[Philosophy]]\"]\nstatus: done\n---\n",
  "Resources/Why We Sleep.md": "---\ntype: book\nauthor: Matthew Walker\nstatus: saved\n---\n",
  "Notes/Secret.md": "---\ntopics: [\"[[Philosophy]]\"]\nprivate: true\n---\nHidden.",
  "Paths/Philosophy roadmap.md": "---\ntopics: [\"[[Philosophy]]\"]\n---\n## Stage 1 · Greeks\n- [x] [[The Republic]]\n\n## Stage 2 · Stoics\n- [ ] [[Meditations]]: books 2–4\n- [ ] Write a note on control\n",
};
const ix = (extra: Record<string, string> = {}): Index => buildIndex(new Map(Object.entries({ ...files, ...extra }).map(([p, c]) => [p, parseDoc(p, c)])));

const draft = (over: Partial<RoadmapDraft> = {}): RoadmapDraft => ({
  title: "Stoicism: a roadmap", description: "From the Greeks to today.", intro: "Start with the sources.", at: "2026-12-07T10:00:00Z", model: "claude-opus-5-5",
  stages: [
    { name: "Foundations", weeks: 3, goal: "Know the main ideas.", steps: [
      { kind: "have", title: "meditations", what: "books 2–4" },
      { kind: "new", title: "Letters from a Stoic", author: "Seneca", type: "book", url: "https://en.wikipedia.org/wiki/Epistulae_Morales_ad_Lucilium", about: "Seneca's letters.", what: "letters 1–20" },
      { kind: "task", title: "Write a note on the dichotomy of control" },
    ] },
    { name: "Later Stoics", weeks: 1, goal: "", steps: [{ kind: "new", title: "Discourses", author: "Epictetus", type: "book" }] },
    { name: "Today", goal: "See it used.", steps: [{ kind: "new", title: "Letters from a Stoic", author: "Seneca", type: "book", what: "again" }] },
  ],
  ...over,
});

describe("the answers", () => {
  it("fall back to the defaults for anything missing or odd", () => {
    expect(prefsOf(undefined)).toEqual(DEFAULT_PREFS);
    expect(prefsOf({ depth: "deep", hours: 99, formats: ["books", "tv"], lang: "he", why: "  fun " })).toEqual({ ...DEFAULT_PREFS, depth: "deep", formats: ["books"], lang: "he", why: "fun" });
  });

  it("go into the prompt with the library, its <tags> escaped", () => {
    const p = roadmapPrompt("Topic: X", "X", { ...DEFAULT_PREFS, why: "I want <more>", hours: 1, formats: ["podcasts"], lang: "both" });
    expect(p).toContain("Why: I want ‹more›");
    expect(p).toContain("about 1 hour a week");
    expect(p).toContain("Formats: podcasts");
    expect(p).toContain("Language: English and Hebrew");
    expect(p).toContain("<library>\nTopic: X\n</library>");
  });

  it("are kept per topic in .hub/roadmap", () => {
    expect(roadmapPath("Philosophy/Stoicism")).toBe(".hub/roadmap/philosophy-stoicism.json");
  });
});

describe("what Claude reads", () => {
  it("the topic as Explore sees it, with saved links elsewhere, never a locked note", () => {
    const c = roadmapContext(ix(), "Philosophy");
    expect(c).toContain("Topic: Philosophy");
    expect(c).toContain("- The Republic (Plato) · book · done");
    expect(c).toContain("Saved elsewhere in the library:\n- Why We Sleep (Matthew Walker) · saved");
    expect(c).not.toContain("Secret");
  });

  it("Explore's context names the roadmap's current stage and next steps", () => {
    const c = exploreContext(ix(), "Philosophy");
    expect(c).toContain(`"Philosophy roadmap": 1 of 3 steps done; now at Stage 2 · Stoics (stage 2 of 2), next:`);
    expect(c).toContain("  - [[Meditations]]: books 2–4\n  - Write a note on control");
  });
});

describe("reading the draft", () => {
  it("tidies it: no empty steps or stages, links only when http(s), weeks rounded", () => {
    const d = tidyDraft({
      title: " Stoicism ", description: null, intro: "Why", stages: [
        { name: "A", weeks: 2.6, goal: "g", steps: [
          { kind: "new", title: "X", author: "Y", type: "magazine", url: "javascript:alert(1)", about: null, what: "" },
          { kind: "task", title: "  " },
        ] },
        { name: "Empty", steps: [{ kind: "have", title: "" }] },
      ],
    }, { at: "t", model: "m" })!;
    expect(d.title).toBe("Stoicism");
    expect(d.stages).toHaveLength(1);
    expect(d.stages[0].weeks).toBe(3);
    expect(d.stages[0].steps).toEqual([{ kind: "new", title: "X", author: "Y", type: "other" }]);
    expect(tidyDraft({ title: "x", stages: [{ name: "a", steps: [] }] }, { at: "t", model: "m" })).toBeNull();
  });
});

describe("making the roadmap", () => {
  const opts = (i: Index) => ({ topicRef: "[[Stoicism]]", today: "2026-12-07", taken: (p: string) => i.docs.has(p) });

  it("writes the path in stages and a saved link per new work, linking what's already in the library", () => {
    const i = ix();
    const d = draft();
    const m = makeRoadmap(i, d, new Set(allKeys(d)), opts(i));
    expect(m.path).toBe("Paths/Stoicism a roadmap.md");
    const path = m.files[0].content;
    const { fm, body } = splitFrontmatter(path);
    expect(fm).toMatchObject({ title: "Stoicism: a roadmap", topics: ["[[Stoicism]]"], description: "From the Greeks to today.", created: "2026-12-07" });
    expect(body).toBe([
      "Start with the sources.",
      "",
      "## Stage 1 · Foundations (≈3 weeks)",
      "Goal: Know the main ideas.",
      "",
      "- [ ] [[Meditations]]: books 2–4",
      "- [ ] [[Letters from a Stoic]]: letters 1–20",
      "- [ ] Write a note on the dichotomy of control",
      "",
      "## Stage 2 · Later Stoics (≈1 week)",
      "",
      "- [ ] [[Discourses]]",
      "",
      "## Stage 3 · Today",
      "Goal: See it used.",
      "",
      "- [ ] [[Letters from a Stoic]]: again",
      "",
    ].join("\n"));
    // the app reads it as a roadmap in three stages
    expect(parseStages(body).stages.map((s) => [s.title, s.steps.length])).toEqual([
      ["Stage 1 · Foundations (≈3 weeks)", 3], ["Stage 2 · Later Stoics (≈1 week)", 1], ["Stage 3 · Today", 1],
    ]);
    // one file per new work, even when two stages name it
    expect(m.created).toEqual(["Resources/Letters from a Stoic.md", "Resources/Discourses.md"]);
    expect(m.linked).toBe(1);
    const letters = splitFrontmatter(m.files[1].content).fm;
    expect(letters).toMatchObject({ type: "book", author: "Seneca", url: "https://en.wikipedia.org/wiki/Epistulae_Morales_ad_Lucilium", topics: ["[[Stoicism]]"], status: "saved", added: "2026-12-07", summary: "Seneca's letters.", suggested: true, enrich: "pending" });
    expect(splitFrontmatter(m.files[2].content).fm.enrich).toBeUndefined(); // no link: nothing for the enricher
  });

  it("leaves out what isn't ticked, numbers the stages again, and never overwrites a file", () => {
    const i = ix({ "Paths/Stoicism a roadmap.md": "x" });
    const d = draft();
    const keep = new Set([stepKey(1, 0), stepKey(2, 0)]);
    const m = makeRoadmap(i, d, keep, opts(i));
    expect(m.path).toBe("Paths/Stoicism a roadmap 2.md");
    const body = splitFrontmatter(m.files[0].content).body;
    expect(body).toContain("## Stage 1 · Later Stoics");
    expect(body).toContain("## Stage 2 · Today");
    expect(body).not.toContain("Foundations");
  });

  it("a new work already saved links the saved one; a 'have' that isn't there becomes new", () => {
    const i = ix();
    const d = draft({ stages: [{ name: "S", goal: "", steps: [{ kind: "new", title: "Why we sleep", type: "book" }, { kind: "have", title: "Enchiridion" }] }] });
    const m = makeRoadmap(i, d, new Set(allKeys(d)), opts(i));
    expect(m.files[0].content).toContain("- [ ] [[Why We Sleep]]\n- [ ] [[Enchiridion]]");
    expect(m.created).toEqual(["Resources/Enchiridion.md"]);
  });

  it("finds a page by its title, ignoring case and accents, never a locked note", () => {
    const i = ix();
    expect(findInLibrary(i, "THE REPUBLIC")).toBe("Resources/The Republic.md");
    expect(findInLibrary(i, "Secret")).toBeUndefined();
  });
});
