/* Renaming a file re-points the links that open it, and only those: a note and a topic (or two notes in different
   folders) can have the same name. src/state/store.ts renameFile, shared/index.ts linkOpens, shared/vault.ts renameLinks. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renameLinks } from "../shared/vault.ts";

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

describe("renameLinks", () => {
  it("says which links are in the topics property", () => {
    const seen: [string, boolean][] = [];
    renameLinks("---\nup: \"[[A]]\"\ntopics:\n  - \"[[A]]\"\n  - \"[[x/A]]\"\nrelated: \"[[A]]\"\n---\ntopics: [[A]]\n", "A", (t, inTopics) => { seen.push([t, inTopics]); return null; });
    expect(seen).toEqual([["A", false], ["A", true], ["x/A", true], ["A", false], ["A", false]]);
  });
});
