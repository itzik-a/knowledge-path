/* Renaming a file re-points the links that open it, and only those: a note and a topic (or two notes in different
   folders) can have the same name. src/state/store.ts renameFile, shared/index.ts keepLinks, shared/vault.ts mapLinks. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mapLinks } from "../shared/vault.ts";

let s: typeof import("../src/state/store.ts");
beforeEach(async () => {
  vi.resetModules();
  s = await import("../src/state/store.ts");
  s.memoryOnly();
  s.noStamps();
  await s.init();
});

describe("renaming a note that shares its name", () => {
  it("with a topic: the topic's links stay", () => {
    s.writeFile("Topics/Cooking.md", "---\nname: Cooking\n---\n");
    s.writeFile("Notes/Cooking.md", "my own\n");
    s.writeFile("Notes/Soup.md", "---\ntopics:\n  - \"[[Cooking]]\"\n---\nsee [[Notes/Cooking|the note]]\n");
    expect(s.renameFile("Notes/Cooking.md", "Notes/Kitchen.md")).toBe(true);
    expect(s.readFile("Notes/Soup.md")).toBe("---\ntopics:\n  - \"[[Cooking]]\"\n---\nsee [[Kitchen|the note]]\n");
    expect(s.getIndex().topicsOf.get("Notes/Soup.md")).toEqual(["Cooking"]);
  });
  it("and renaming the topic takes its pages along, not the note's links", () => {
    s.writeFile("Topics/Cooking.md", "---\nname: Cooking\n---\n");
    s.writeFile("Notes/Cooking.md", "my own\n");
    s.writeFile("Notes/Soup.md", "---\ntopics: [\"[[Cooking]]\"]\n---\nsee [[Notes/Cooking]]\n");
    s.renameFile("Topics/Cooking.md", "Topics/Food.md");
    expect(s.readFile("Notes/Soup.md")).toBe("---\ntopics: [\"[[Food]]\"]\n---\nsee [[Notes/Cooking]]\n");
  });
  it("with a note in another folder: only links that open the renamed one follow", () => {
    s.writeFile("Notes/Work/Plan.md", "work\n");
    s.writeFile("Notes/Home/Plan.md", "home\n");
    s.writeFile("Notes/List.md", "[[Notes/Work/Plan]] and [[Notes/Home/Plan#Now|home]]\n");
    s.renameFile("Notes/Work/Plan.md", "Notes/Work/Roadmap.md");
    expect(s.readFile("Notes/List.md")).toBe("[[Roadmap]] and [[Notes/Home/Plan#Now|home]]\n");
  });
  it("to a name another file has: links get the path, so they still open the renamed one", () => {
    s.writeFile("Notes/Home/Plan.md", "home\n");
    s.writeFile("Notes/Work/Draft.md", "work\n");
    s.writeFile("Notes/List.md", "[[Draft]]\n");
    s.renameFile("Notes/Work/Draft.md", "Notes/Work/Plan.md");
    expect(s.readFile("Notes/List.md")).toBe("[[Notes/Work/Plan]]\n");
  });
  it("with no other of the name, every way of writing the link follows, its own page's too", () => {
    s.writeFile("Notes/Kant.md", "me: [[Kant]]\n");
    s.writeFile("Notes/List.md", "[[kant]] ![[Kant#Ethics]] [[Notes/Kant|K]] [[Kant $1]]\n");
    s.renameFile("Notes/Kant.md", "Notes/Immanuel $1.md");
    expect(s.readFile("Notes/List.md")).toBe("[[Immanuel $1]] ![[Immanuel $1#Ethics]] [[Immanuel $1|K]] [[Kant $1]]\n");
    expect(s.readFile("Notes/Immanuel $1.md")).toBe("me: [[Immanuel $1]]\n");
  });
});

describe("a topic renamed or moved", () => {
  beforeEach(() => {
    s.writeFiles([
      { path: "Topics/Philosophy.md", content: "" },
      { path: "Topics/Philosophy/Ethics.md", content: "" },
      { path: "Topics/Politics.md", content: "" },
      { path: "Notes/Virtue.md", content: "---\ntopics:\n  - \"[[Philosophy/Ethics]]\"\n---\n[[Topics/Philosophy/Ethics|here]]\n" },
      { path: "Notes/Logic.md", content: "---\ntopics: [\"[[Philosophy]]\"]\n---\n" },
    ]);
  });
  const topics = (p: string) => s.getIndex().topicsOf.get(p);
  it("the pages of its subtopics stay in them", () => {
    s.renameFile("Topics/Philosophy.md", "Topics/Thought.md");
    expect([topics("Notes/Virtue.md"), topics("Notes/Logic.md")]).toEqual([["Thought/Ethics"], ["Thought"]]);
    expect(s.readFile("Notes/Virtue.md")).toBe("---\ntopics:\n  - \"[[Ethics]]\"\n---\n[[Ethics|here]]\n");
  });
  it("to a name another topic has, the pages of both stay where they were", () => {
    s.writeFile("Topics/Politics/Rights.md", "");
    s.writeFile("Notes/Law.md", "---\ntopics: [\"[[Rights]]\"]\n---\n");
    s.renameFile("Topics/Politics/Rights.md", "Topics/Politics/Ethics.md");
    expect([topics("Notes/Virtue.md"), topics("Notes/Law.md")]).toEqual([["Philosophy/Ethics"], ["Politics/Ethics"]]);
    expect(s.readFile("Notes/Law.md")).toBe("---\ntopics: [\"[[Politics/Ethics|Ethics]]\"]\n---\n");
  });
  it("a new topic with the name of another takes none of its pages", () => {
    s.writeFile("Notes/Care.md", "---\ntopics: [\"[[Ethics]]\"]\n---\n");
    s.writeNamed("Topics/Ethics.md", "");
    expect([topics("Notes/Care.md"), topics("Notes/Virtue.md")]).toEqual([["Philosophy/Ethics"], ["Philosophy/Ethics"]]);
  });
  it("one reached by an old path is found by its name, unless two have it", () => {
    s.writeFile("Notes/Old.md", "---\ntopics: [\"[[Thinking/Ethics]]\"]\n---\n");
    expect(topics("Notes/Old.md")).toEqual(["Philosophy/Ethics"]);
    s.writeFile("Topics/Politics/Ethics.md", "");
    expect(topics("Notes/Old.md") ?? []).toEqual([]);
  });
});

describe("a note moved to another folder", () => {
  it("links with its path follow, plain ones stay as they are", () => {
    s.writeFile("Notes/Work/Plan.md", "work\n");
    s.writeFile("Notes/Home/Plan.md", "home\n");
    s.writeFile("Notes/Idea.md", "idea\n");
    s.writeFile("Notes/List.md", "[[Notes/Work/Plan|w]] [[Notes/Home/Plan]] [[Idea]]\n");
    s.renameFile("Notes/Work/Plan.md", "Notes/Old/Plan.md");
    s.renameFile("Notes/Idea.md", "Notes/Old/Idea.md");
    expect(s.readFile("Notes/List.md")).toBe("[[Notes/Old/Plan|w]] [[Notes/Home/Plan]] [[Idea]]\n");
  });
});

describe("retitling", () => {
  it("a note at the top of the vault stays there", async () => {
    const { retitle } = await import("../src/state/actions.ts");
    s.writeFile("Foo.md", "text\n");
    expect(retitle("Foo.md", "Bar")).toBe("Bar.md");
    expect(s.readFile("Bar.md")).toBe("text\n");
  });
});

describe("mapLinks", () => {
  it("says which links are in the topics property", () => {
    const seen: [string, boolean][] = [];
    mapLinks("---\nup: \"[[A]]\"\ntopics:\n  - \"[[A]]\"\n  - \"[[x/A]]\"\nrelated: \"[[A]]\"\n---\ntopics: [[A]]\n", (t, inTopics) => { seen.push([t, inTopics()]); return null; });
    expect(seen).toEqual([["A", false], ["A", true], ["x/A", true], ["A", false], ["A", false]]);
  });
});
