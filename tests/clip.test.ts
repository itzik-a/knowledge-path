import { describe, expect, it } from "vitest";
import { clipNote, clipPrompt, clipQuery, translateTo } from "../shared/clip.ts";

describe("clipQuery", () => {
  it("lists every command for clip or clipboard", () => {
    expect(clipQuery("clip")).toEqual({ all: true });
    expect(clipQuery("Clipboard")).toEqual({ all: true });
  });
  it("reads a command after clip, else a question", () => {
    expect(clipQuery("clip fix")).toEqual({ cmd: "fix" });
    expect(clipQuery("clip translate")).toEqual({ cmd: "translate" });
    expect(clipQuery("clip summarize")).toEqual({ cmd: "summarise" });
    expect(clipQuery("clip why is this slow?")).toEqual({ cmd: "ask", question: "why is this slow?" });
    expect(clipQuery("ask clip who wrote it")).toEqual({ cmd: "ask", question: "who wrote it" });
    expect(clipQuery("ask the clipboard: what's the date")).toEqual({ cmd: "ask", question: "what's the date" });
  });
  it("isn't a clipboard command for other things", () => {
    expect(clipQuery("clipping")).toBeNull();
    expect(clipQuery("fix the sink")).toBeNull();
  });
});

describe("prompts", () => {
  it("translates Hebrew into English and the rest into Hebrew", () => {
    expect(translateTo("שלום לכולם, מה שלומכם?")).toBe("English");
    expect(translateTo("Good morning everyone")).toBe("Hebrew");
    expect(clipPrompt({ cmd: "translate" }, "Good morning")).toContain("into Hebrew");
  });
  it("puts the copied text in a block and cuts a long one", () => {
    const p = clipPrompt({ cmd: "ask", question: "Who?" }, "a".repeat(13000));
    expect(p).toContain("<copied>");
    expect(p).toContain("[…cut]");
    expect(p.endsWith("Who?")).toBe(true);
  });
  it("keeps the answer and the copied text in a note", () => {
    const n = clipNote({ cmd: "summarise" }, "# Big news\nMore lines", "The gist.", "Claude Haiku");
    expect(n.title).toBe("Summary: Big news");
    expect(n.body).toContain("The gist.");
    expect(n.body).toContain("> [!quote] The copied text\n> # Big news\n> More lines");
    expect(n.body).toContain("*Claude Haiku · Summarise the clipboard*");
  });
});
