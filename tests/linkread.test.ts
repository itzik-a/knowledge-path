import { describe, expect, it } from "vitest";
import { articleFile, articlePathFor, fetchedPage, linkAskPrompt, tidyText, usableArticle } from "../shared/linkread.ts";
import { articleText } from "../shared/summary.ts";

const long = "A paragraph about sleep and memory. ".repeat(12);

describe("the article file", () => {
  it("is in the enricher's format, so articleText reads it back", () => {
    const f = articleFile("Why  we sleep", "https://example.com/a", `\n${long}\n\n\n\nMore.  \n`);
    expect(f.startsWith("# Why we sleep\n\nSource: <https://example.com/a>\n\n")).toBe(true);
    expect(articleText(f)).toBe(tidyText(`${long}\n\nMore.`));
  });
  it("goes where the link already points, else after the link's name", () => {
    expect(articlePathFor("Resources/Why We Sleep.md")).toBe(".hub/articles/Why We Sleep.md");
    expect(articlePathFor("Resources/Why We Sleep.md", ".hub/articles/Old name.md")).toBe(".hub/articles/Old name.md");
    expect(articlePathFor("Resources/Why We Sleep.md", "Notes/elsewhere.md")).toBe(".hub/articles/Why We Sleep.md");
    // a recipe of the same name has one there already
    expect(articlePathFor("Resources/Why We Sleep.md", undefined, (p) => p === ".hub/articles/Why We Sleep.md")).toBe(".hub/articles/Why We Sleep 2.md");
  });
  it("counts too little text as nothing saved", () => {
    expect(usableArticle("# T\n\nSource: <https://x.y>\n\nPlease enable JavaScript.")).toBe("");
    expect(usableArticle(articleFile("T", "https://x.y", long))).toBe(tidyText(long));
    expect(usableArticle(undefined)).toBe("");
  });
});

describe("asking about a link", () => {
  it("sends the saved text when there is some", () => {
    const p = linkAskPrompt({ title: "T", url: "https://x.y", article: "The <b>text</b>.", notes: "## My take\nGood." }, " What does it say? ");
    expect(p).toContain('<page title="T" url="https://x.y">\nThe ‹b›text‹/b›.\n</page>');
    expect(p).toContain("<notes>\n## My take\nGood.\n</notes>");
    expect(p.endsWith("Their question: What does it say?")).toBe(true);
    expect(p).not.toContain("web_fetch");
  });
  it("asks Claude to open the page when nothing is saved", () => {
    const p = linkAskPrompt({ title: "T", url: "https://x.y/a?b=1" }, "Why?");
    expect(p).toContain("Open it with web_fetch: https://x.y/a?b=1");
    expect(p).not.toContain("<page");
    expect(p).not.toContain("<notes>");
  });
});

describe("reading the fetch tool's result", () => {
  const ok = (data: string, title = "Page") => ({ type: "web_fetch_tool_result", tool_use_id: "t", content: { type: "web_fetch_result", url: "https://x.y", retrieved_at: null, content: { type: "document", title, citations: null, source: { type: "text", media_type: "text/plain", data } } } });
  const err = (code: string) => ({ type: "web_fetch_tool_result", tool_use_id: "t", content: { type: "web_fetch_tool_result_error", error_code: code } });
  it("takes the page's text and title", () => {
    expect(fetchedPage([{ type: "server_tool_use" }, ok(long), { type: "text", text: "done" }])).toEqual({ ok: true, url: "https://x.y", title: "Page", text: tidyText(long) });
  });
  it("says why when there's nothing", () => {
    expect(fetchedPage([{ type: "text", text: "hi" }])).toBeNull();
    expect(fetchedPage([err("url_not_accessible")])).toEqual({ ok: false, error: expect.stringContaining("didn't let Claude in") });
    expect(fetchedPage([ok("Enable JavaScript")])).toEqual({ ok: false, error: expect.stringContaining("nothing readable") });
    const pdf = { type: "web_fetch_tool_result", content: { type: "web_fetch_result", url: "u", content: { source: { type: "base64", media_type: "application/pdf", data: "JVBE" } } } };
    expect(fetchedPage([pdf])).toEqual({ ok: false, error: expect.stringContaining("PDF") });
  });
  it("uses the last result when Claude fetched twice", () => {
    expect(fetchedPage([err("unavailable"), ok(long, "Second")])).toMatchObject({ ok: true, title: "Second" });
  });
});
