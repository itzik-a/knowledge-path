import { beforeEach, describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { applyFolds, foldClick, unfoldAround } from "../src/lib/fold.ts";

const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) } });

function page(html: string) {
  const { document, window } = parseHTML(`<html><body><div id="p" data-fold="Notes/A.md">${html}</div></body></html>`);
  Object.assign(globalThis, { document, getSelection: () => "", window: Object.assign(window, { getSelection: () => "" }), HTMLElement: window.HTMLElement });
  return document.getElementById("p") as unknown as HTMLElement;
}
const hidden = (root: HTMLElement) => Array.from(root.children).filter((c) => c.classList.contains("fold-hid")).map((c) => c.textContent);

describe("folding sections", () => {
  beforeEach(() => store.clear());
  const html = "<h2>One</h2><p>a</p><h3>Sub</h3><p>b</p><h2>Cards</h2><ul><li>q</li></ul><h2>Two</h2><p>c</p>";

  it("folds Cards at first; a heading hides down to the next of its level", () => {
    const root = page(html);
    applyFolds(root, "Notes/A.md");
    expect(hidden(root)).toEqual(["q"]);
    expect(root.querySelectorAll(".fold-btn").length).toBe(4);
    foldClick(root, "Notes/A.md", root.querySelector("h2 .fold-btn") as HTMLElement);
    expect(hidden(root)).toEqual(["a", "Sub", "b", "q"]);
    // kept for the page: a new render folds the same
    const again = page(html);
    applyFolds(again, "Notes/A.md");
    expect(hidden(again)).toEqual(["a", "Sub", "b", "q"]);
  });

  it("opens Cards when I open it, and find opens a fold around a match", () => {
    const root = page(html);
    applyFolds(root, "Notes/A.md");
    foldClick(root, "Notes/A.md", root.children[4].querySelector(".fold-btn") as HTMLElement);
    expect(hidden(root)).toEqual([]);
    foldClick(root, "Notes/A.md", root.children[2].querySelector(".fold-btn") as HTMLElement); // Sub
    expect(hidden(root)).toEqual(["b"]);
    unfoldAround(root.children[3].firstChild!);
    expect(hidden(root)).toEqual([]);
  });
});
