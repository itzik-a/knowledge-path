import { describe, expect, it } from "vitest";
import { HABIT_PICKS, ICON_EMOJI, TOPIC_PICKS, iconOf, iconText, isIconName, type IconName } from "../shared/icons.ts";

describe("line icons", () => {
  it("reads a name as itself", () => {
    expect(iconOf("dna")).toBe("dna");
    expect(iconOf(" lotus ")).toBe("lotus");
    expect(isIconName("toString")).toBe(false);
    expect(iconOf("toString")).toBeUndefined();
  });

  it("maps the emoji written before (with or without the variation selector) to an icon", () => {
    expect(iconOf("🧬")).toBe("dna");
    expect(iconOf("🏛️")).toBe("landmark");
    expect(iconOf("🏛")).toBe("landmark");
    expect(iconOf("🦉")).toBe("owl");
    expect(iconOf("🧠")).toBe("brain");
    expect(iconOf("🧘")).toBe("lotus");
    expect(iconOf("🧘‍♀️")).toBe("lotus");
    expect(iconOf("⏱️")).toBe("timer");
    expect(iconOf("💊")).toBe("pill");
    expect(iconOf("🚶")).toBe("walk");
    expect(iconOf("📖")).toBe("book");
    expect(iconOf("📺")).toBe("tv");
  });

  it("has no icon for an unknown emoji or nothing", () => {
    expect(iconOf("🦩")).toBeUndefined();
    expect(iconOf("")).toBeUndefined();
    expect(iconOf(undefined)).toBeUndefined();
    expect(iconOf(3)).toBeUndefined();
  });

  it("gives text an emoji", () => {
    expect(iconText("lotus")).toBe("🧘");
    expect(iconText("🦩")).toBe("🦩");
    expect(iconText(undefined)).toBe("");
  });

  it("offers only icons that exist, each once", () => {
    for (const list of [TOPIC_PICKS, HABIT_PICKS]) {
      expect(list.every(isIconName)).toBe(true);
      expect(new Set(list).size).toBe(list.length);
    }
  });

  it("gives each emoji to one icon (except 📖, a book when picked)", () => {
    const seen = new Map<string, IconName>();
    const twice: string[] = [];
    for (const [name, list] of Object.entries(ICON_EMOJI) as [IconName, readonly string[]][]) {
      for (const e of list) {
        const k = e.replace(/️/g, "");
        if (seen.has(k) && seen.get(k) !== name) twice.push(`${e} ${seen.get(k)}/${name}`);
        else seen.set(k, name);
      }
    }
    expect(twice).toEqual(["📖 book/chapter"]);
  });
});
