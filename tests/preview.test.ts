import { describe, expect, it } from "vitest";
import { buildIndex, parseDoc } from "../shared/index.ts";
import { previewOf } from "../src/state/preview.ts";

describe("the launcher's preview", () => {
  const ix = buildIndex(new Map([
    ["Notes/Open.md", "Plain words\n"],
    ["Notes/Locked abcd1234.md", `---\ntitle: "Diary"\nprivate: true\n---\nmy secret body\n`],
  ].map(([p, t]) => [p, parseDoc(p, t)])));
  it("shows a note's text", () => {
    expect(previewOf(ix, "doc:Notes/Open.md")?.html).toContain("Plain words");
  });
  it("shows a locked note only as locked, even when it's open on this device", () => {
    const p = previewOf(ix, "doc:Notes/Locked abcd1234.md");
    expect(p?.locked).toBe(true);
    expect(p?.html).toBe("");
  });
});
