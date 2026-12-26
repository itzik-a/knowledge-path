import { expect, it } from "vitest";
import { buildIndex, parseDoc } from "../shared/index.ts";
import { linkInfoOf } from "../src/lib/linkinfo";

it("two addresses that differ only in the case of their path are two links", () => {
  const files = { "Resources/A.md": ["https://youtu.be/aB1", "One"], "Resources/B.md": ["https://youtu.be/Ab1", "Two"] };
  const ix = buildIndex(new Map(Object.entries(files).map(([p, [url, site]]) => [p, parseDoc(p, `---\ntype: video\nurl: ${url}\nsite: ${site}\n---\n`)])));
  expect(linkInfoOf(ix, "https://YouTu.be/aB1")?.site).toBe("One");
  expect(linkInfoOf(ix, "https://www.youtu.be/Ab1/")?.site).toBe("Two");
  expect(linkInfoOf(ix, "https://youtu.be/ab1")).toBeUndefined();
});
