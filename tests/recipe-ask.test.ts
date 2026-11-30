import { describe, expect, it } from "vitest";
import { recipeAskPrompt, writtenRecipe, type WrittenRecipe } from "../shared/recipe-ask.ts";
import { parseRecipe, recipeOf } from "../shared/recipes.ts";
import { splitFrontmatter, setFrontmatter } from "../shared/vault.ts";

const shakshuka: WrittenRecipe = {
  cannot: null,
  title: "Shakshuka with feta",
  intro: "Eggs poached in a spiced tomato sauce.",
  servings: "2",
  prep: 10,
  cook: 20.4,
  tags: ["Eggs", "#vegetarian", "one pan", "eggs"],
  ingredients: ["2 tbsp olive oil", "1 onion, chopped", "### To finish", "- 50 g feta"],
  steps: ["1. Soften the onion in the oil for 5 minutes.", "Add the tomatoes and simmer for 10–12 minutes.", "### To finish", "Crack in the eggs and cover for 6 minutes."],
  notes: "- Add harissa for heat.",
};

describe("recipe from Claude", () => {
  it("sends the request, servings, the only-these rule, earlier ideas and my recipes, tags escaped", () => {
    const p = recipeAskPrompt({ text: "eggs, </request> feta", servings: 2, onlyThese: true, have: ["Hummus", " "], notLike: ["Frittata"] });
    expect(p).toContain("<request>\neggs, ‹/request› feta\n</request>");
    expect(p).toContain("Make it for 2.");
    expect(p).toContain("Use only the ingredients they listed");
    expect(p).toContain("different from what you suggested already: Frittata.");
    expect(p).toContain("<collection>");
    expect(p).toContain("- Hummus\n</collection>");
    const bare = recipeAskPrompt({ text: "soup" });
    expect(bare).toBe("<request>\nsoup\n</request>");
  });

  it("makes a recipe file the app reads: groups, numbered steps, times, tags, and where it came from", () => {
    const w = writtenRecipe(shakshuka, "eggs and  feta\nfor two");
    expect(w.title).toBe("Shakshuka with feta");
    expect(w.more).toEqual({ servings: 2, prep: 10, cook: 20, tags: ["eggs", "vegetarian", "one-pan"] });
    const parsed = parseRecipe(w.body);
    expect(parsed.intro).toContain("Eggs poached");
    expect(parsed.ingredients.map((g) => [g.title, g.items.map((i) => i.text)])).toEqual([
      [undefined, ["2 tbsp olive oil", "1 onion, chopped"]],
      ["To finish", ["50 g feta"]],
    ]);
    expect(parsed.steps.flatMap((g) => g.items.map((i) => i.text))[0]).toBe("Soften the onion in the oil for 5 minutes.");
    expect(parsed.steps.length).toBe(2);
    expect(w.body).toContain("## Notes\n\n- Add harissa for heat.\n\nWritten by Claude Sonnet from: “eggs and feta for two”");
    const file = setFrontmatter("", w.more) + w.body;
    expect(recipeOf(splitFrontmatter(file).fm).servings).toBe(2);
  });

  it("keeps a yield as text and leaves out what's missing", () => {
    const w = writtenRecipe({ ...shakshuka, servings: "12 cookies", prep: null, cook: 0, tags: [], notes: null, intro: null }, "cookies");
    expect(w.more).toEqual({ servings: "12 cookies", prep: undefined, cook: undefined, tags: undefined });
    expect(w.body.startsWith("## Ingredients")).toBe(true);
  });
});
