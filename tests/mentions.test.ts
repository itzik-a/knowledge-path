import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc } from "../shared/index.ts";
import { allNames, contextOf, findMentions, linkFor, linkMentions, linkNameOf, makeMatcher, maskText, mentionsIn, relatedQuery, relatedTo, unlinkedMentions } from "../shared/mentions.ts";

const ix = (files: Record<string, string>) => buildIndex(new Map(Object.entries(files).map(([p, c]) => [p, parseDoc(p, c)])));

describe("findMentions", () => {
  const m = makeMatcher([
    { name: "Marcus Aurelius", target: "People/Marcus Aurelius.md" },
    { name: "Marcus", target: "Notes/Marcus.md" },
    { name: "Stoicism", target: "Topics/Philosophy/Stoicism.md" },
    { name: "סטואה", target: "Notes/סטואה.md" },
    { name: "Love", target: "Notes/Love.md" },
    { name: "AI", target: "Notes/AI.md" },
    { name: "Merleau-Ponty", target: "People/Merleau-Ponty.md" },
  ]);
  const names = (body: string) => findMentions(body, m).map((x) => `${x.text}→${x.target.split("/").pop()}`);

  it("finds whole words, any case, longest name first", () => {
    expect(names("I read marcus aurelius on Stoicism.")).toEqual(["marcus aurelius→Marcus Aurelius.md", "Stoicism→Stoicism.md"]);
    // one Latin word only with its capitals
    expect(names("on stoicism")).toEqual([]);
    expect(names("Marcus wrote.")).toEqual(["Marcus→Marcus.md"]);
    expect(names("Stoicisms and neostoicism")).toEqual([]);
    expect(names("Merleau-Ponty and merleau ponty")).toEqual(["Merleau-Ponty→Merleau-Ponty.md", "merleau ponty→Merleau-Ponty.md"]);
  });
  it("doesn't join a name across punctuation or lines", () => {
    expect(names("Marcus.\nAurelius")).toEqual(["Marcus→Marcus.md"]);
  });
  it("takes a Hebrew name after prefix letters, and ignores vowel marks", () => {
    const r = findMentions("למדתי על הסְטוֹאָה ובסטואה היום", m);
    expect(r.map((x) => x.text)).toEqual(["סְטוֹאָה", "סטואה"]);
    expect(r[0].start).toBe("למדתי על ה".length);
    const pointed = findMentions("על הַסְּטוֹאָה", m)[0];
    expect(pointed.text).toBe("סְּטוֹאָה");
  });
  it("counts short names and common words only with the title's capitals", () => {
    expect(names("love is all, but Love is a note. AI and ai.")).toEqual(["Love→Love.md", "AI→AI.md"]);
  });
  it("an ordinary word (also written in lowercase) doesn't count by its first capital at the start of a sentence, line, list item or heading", () => {
    const t = makeMatcher([{ name: "Test", target: "Notes/Test.md" }, { name: "Marcus", target: "Notes/Marcus.md" }, { name: "AI", target: "Notes/AI.md" }], (w) => ["test", "ai"].includes(w));
    const found = (body: string) => findMentions(body, t).map((x) => x.text);
    expect(found("Test the new rate.")).toEqual([]);
    expect(found("Done. Test it again! Test? (Test")).toEqual([]);
    expect(found("- [ ] Test the bins\n## Test\n> Test\n1. **Test**")).toEqual([]);
    expect(found("ran the Test today")).toEqual(["Test"]);
    expect(found("[[Other]] Test")).toEqual(["Test"]);
    // a name (never in lowercase) and a name with more capitals count anywhere
    expect(found("Marcus is quoted. AI is here.")).toEqual(["Marcus", "AI"]);
  });
  it("skips code, links, URLs, tags, comments, callout headers and highlights", () => {
    const body = [
      "`Stoicism` and [[Stoicism]] and [the Stoicism page](https://x.org/Stoicism)",
      "```", "Stoicism in code", "```",
      "https://example.com/Stoicism #stoicism %% Stoicism %%",
      "> [!info] A callout",
      "## Highlights", "> Stoicism in a quote", "",
      "## After", "Stoicism counts here",
    ].join("\n");
    expect(maskText(body).length).toBe(body.length);
    expect(findMentions(body, m).map((x) => body.slice(0, x.start).split("\n").length)).toEqual([11]);
  });
});

describe("linking", () => {
  it("writes [[Name]] or [[Name|as written]], escaped in a table", () => {
    expect(linkFor("Stoicism", "Stoicism")).toBe("[[Stoicism]]");
    expect(linkFor("Stoicism", "stoicism")).toBe("[[Stoicism|stoicism]]");
    expect(linkFor("Stoicism", "stoicism", true)).toBe("[[Stoicism\\|stoicism]]");
    const body = "On the stoa.\n| a | The Stoa |\nולמדתי בסטואה";
    const m = makeMatcher([{ name: "The Stoa", target: "S" }, { name: "סטואה", target: "H" }]);
    const out = linkMentions(body, findMentions(body, m), (t) => (t === "S" ? "The Stoa" : "סטואה"));
    expect(out).toBe("On [[The Stoa|the stoa]].\n| a | [[The Stoa]] |\nולמדתי ב[[סטואה]]");
    expect(contextOf("a ".repeat(100) + "X" + " b".repeat(100), 200, 201, 20)).toMatch(/^….*X.*…$/);
  });
});

describe("in the vault", () => {
  const v = ix({
    "Topics/Philosophy.md": "---\nicon: 🏛️\n---\n",
    "Topics/Philosophy/Stoicism.md": "",
    "People/Marcus Aurelius.md": "---\naliases: [Marcus]\n---\nEmperor.",
    "Notes/Control.md": "---\ntopics: [\"[[Stoicism]]\"]\n---\nWhat Marcus says about control. #ethics\n\n## Dichotomy\n\nSee [[Epictetus]].",
    "Notes/Linked.md": "[[Marcus Aurelius]] already linked, Marcus again.",
    "Notes/Epictetus.md": "Enchiridion. Marcus Aurelius read him.",
    "Notes/Fate.md": "---\ntopics: [\"[[Stoicism]]\"]\n---\nAmor fati. #ethics\n\nSee [[Epictetus]].",
    "Notes/Locked.md": "---\nprivate: true\n---\nMarcus",
    "Resources/Meditations.md": "---\ntype: book\nauthor: Marcus Aurelius\n---\n",
    "Resources/Letters.md": "---\ntype: book\nauthor: Seneca\n---\nMarcus is quoted. ## Highlights",
  });
  it("knows ordinary words from the vault's lowercase ones", () => {
    const w = ix({ "Notes/Test.md": "---\nremind: 2026-12-08T09:00\n---\n", "Notes/Bank.md": "Test the rate; a test is due.", "Notes/Loan.md": "Ask about the Test results." });
    expect(unlinkedMentions(w, "Notes/Test.md").map((r) => r.doc.path)).toEqual(["Notes/Loan.md"]);
  });
  it("lists unlinked mentions, not files that already link", () => {
    const rows = unlinkedMentions(v, "People/Marcus Aurelius.md");
    expect(rows.map((r) => r.doc.path).sort()).toEqual(["Notes/Control.md", "Notes/Epictetus.md", "Notes/Locked.md", "Resources/Letters.md"]);
    expect(unlinkedMentions(v, "Notes/Locked.md")).toEqual([]);
  });
  it("finds the pages a note names", () => {
    const ms = mentionsIn(v, "Notes/Epictetus.md", allNames(v));
    expect(ms.map((x) => x.target)).toEqual(["People/Marcus Aurelius.md"]);
    expect(linkNameOf(v, "People/Marcus Aurelius.md")).toBe("Marcus Aurelius");
  });
  it("scores related pages by what they share", () => {
    const r = relatedTo(v, "Notes/Control.md", ["Notes/Fate.md"]);
    expect(r[0].doc.path).toBe("Notes/Fate.md");
    expect(r[0].why).toEqual(["1 link in common", "Stoicism", "#ethics", "Similar words"]);
    // linked either way isn't "related": it's on the page already
    expect(relatedTo(v, "Notes/Control.md").some((x) => x.doc.path === "Notes/Epictetus.md")).toBe(false);
    expect(relatedQuery(v.docs.get("Notes/Control.md")!)).toBe("Control Dichotomy");
  });
});
