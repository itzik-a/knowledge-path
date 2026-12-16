import { describe, expect, it } from "vitest";
import { TRIGGERS, digSubject, isTrigger, reflectBlock, seedLine } from "../shared/reflect.ts";
import { extractTags } from "../shared/vault.ts";

describe("reflect blocks", () => {
  it("puts the cursor mark once, on the first prompt", () => {
    for (const k of ["freewrite", "dig", "savour"] as const) {
      const b = reflectBlock(k);
      expect(b.split("¦")).toHaveLength(2);
      expect(b.indexOf("¦")).toBeLessThan(b.indexOf("\n"));
    }
  });
  it("digs as “you”, or by name in the third person", () => {
    expect(reflectBlock("dig")).toContain("What were you feeling");
    expect(reflectBlock("dig", { thirdPerson: true, name: "Sam" })).toContain("What was Sam feeling");
    expect(reflectBlock("dig", { thirdPerson: true, name: "Sam" })).toContain("What does Sam want");
    expect(digSubject({ thirdPerson: true })).toBe("you");
    expect(digSubject({ name: "Sam" })).toBe("you");
  });
  it("writes seeds as tags the vault reads", () => {
    expect(seedLine()).toBe("- #seed ¦");
    for (const t of TRIGGERS) {
      expect(isTrigger(t.id)).toBe(true);
      expect(extractTags(seedLine(t.id).replace("¦", "an idea"), {})).toEqual([`seed/${t.id}`]);
    }
    expect(isTrigger("nope")).toBe(false);
  });
});
