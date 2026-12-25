/* Thinking counts in max_tokens, so a short answer still needs room (PLAN.md §55): "In this sentence" and Save a page. */
import { beforeEach, expect, it, vi } from "vitest";

const noop = () => {};
vi.stubGlobal("localStorage", { getItem: () => null, setItem: noop, removeItem: noop });
vi.stubGlobal("window", { setTimeout, clearTimeout, addEventListener: noop, removeEventListener: noop, matchMedia: () => ({ matches: false }) });
vi.stubGlobal("document", { addEventListener: noop, removeEventListener: noop, visibilityState: "visible" });

const asked: { max_tokens: number }[] = [];
let answer: { stop_reason: string; content: unknown[] };
class Refused extends Error {}
vi.mock("../src/lib/claude", async (orig) => ({
  ...(await orig<typeof import("../src/lib/claude")>()), claudeKey: () => "a key", recordSpend: () => 0,
  claudeError: (e: Error) => e,
  claudeClient: async () => ({ client: { messages: { create: async (r: { max_tokens: number }) => { asked.push(r); return { usage: {}, ...answer }; } } }, Anthropic: { BadRequestError: Refused } }),
}));
const { askInContext } = await import("../src/state/words.ts");
const { fetchArticle } = await import("../src/state/linkread.ts");
const { writeFile } = await import("../src/state/store.ts");

beforeEach(() => { asked.length = 0; });

it("a word in its sentence: room to think, and an answer that was cut isn't shown as whole", async () => {
  answer = { stop_reason: "end_turn", content: [{ type: "text", text: "a pile of stones\nHebrew: גלעד" }] };
  expect((await askInContext("cairn", "They built a cairn.")).text).toContain("גלעד");
  expect(asked[0].max_tokens).toBeGreaterThanOrEqual(2000);
  answer = { stop_reason: "max_tokens", content: [{ type: "text", text: "a pile of" }] };
  await expect(askInContext("cairn", "They built a cairn.")).rejects.toThrow("cut off");
});

it("saving a page: room to think before opening it", async () => {
  const path = "Resources/A page.md";
  writeFile(path, "---\nurl: https://a.test/page\ntype: article\n---\n");
  answer = { stop_reason: "end_turn", content: [] };
  expect(fetchArticle(path)).toBe(true);
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(asked[0].max_tokens).toBeGreaterThanOrEqual(2000);
});
