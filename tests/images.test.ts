import { describe, expect, it } from "vitest";
import {
  appendImages, changeImage, draggedWidth, fitWithin, imageEmbed, imageEmbeds, imageOpts, imagePathOf, isImageName, isImagePath,
  newImagePath, outputType, removeImage, swapImage,
} from "../shared/images.ts";

describe("image names", () => {
  it("knows pictures, not SVGs or notes", () => {
    expect(isImageName("Image 2026-12-17 21.04.33.jpg")).toBe(true);
    expect(isImageName("x.HEIC")).toBe(true);
    expect(isImageName("Sketch.svg")).toBe(false);
    expect(isImageName("Note")).toBe(false);
    expect(isImagePath(".hub/x.png")).toBe(false);
    expect(isImagePath("Images/x.png")).toBe(true);
  });

  it("makes a dated path, numbered while taken", () => {
    const at = new Date(2026, 11, 17, 21, 4, 3);
    expect(newImagePath(at, "jpg", () => false)).toBe("Images/Image 2026-12-17 21.04.03.jpg");
    const taken = new Set(["Images/Image 2026-12-17 21.04.03.jpg", "Images/Image 2026-12-17 21.04.03 2.jpg"]);
    expect(newImagePath(at, "jpg", (p) => taken.has(p))).toBe("Images/Image 2026-12-17 21.04.03 3.jpg");
  });
});

describe("the corner handle", () => {
  it("asks for a width, never too small, and for none once it fills the room", () => {
    expect(draggedWidth(480, -120, 700)).toBe(360);
    expect(draggedWidth(480, -900, 700)).toBe(80);
    expect(draggedWidth(480, 215, 700)).toBeUndefined();
    expect(draggedWidth(480, 900, 700)).toBeUndefined();
  });
});

describe("the embed", () => {
  it("reads alt text and width after bars", () => {
    expect(imageOpts(undefined)).toEqual({});
    expect(imageOpts("480")).toEqual({ width: 480 });
    expect(imageOpts("480x320")).toEqual({ width: 480 });
    expect(imageOpts("A sunset")).toEqual({ alt: "A sunset" });
    expect(imageOpts("A sunset|480")).toEqual({ alt: "A sunset", width: 480 });
  });

  it("writes them back, keeping an alt text from passing for a width", () => {
    expect(imageEmbed("x.jpg")).toBe("![[x.jpg]]");
    expect(imageEmbed("x.jpg", { alt: "A [sunset] | sea", width: 480 })).toBe("![[x.jpg|A sunset sea|480]]");
    expect(imageEmbed("x.jpg", { alt: "2026" })).toBe("![[x.jpg|2026.]]");
    expect(imageOpts("2026.")).toEqual({ alt: "2026." });
  });

  it("finds embeds outside code, with where they are", () => {
    const body = "Intro ![[a.png|40]] here\n\n![[Images/b.jpg|Sea|480]]\n\n`![[c.jpg]]`\n![[Note]]\n![[d.svg]]";
    const es = imageEmbeds(body);
    expect(es.map((e) => [e.target, e.alt, e.width, e.block])).toEqual([["a.png", undefined, 40, false], ["Images/b.jpg", "Sea", 480, true]]);
    expect(body.slice(es[1].index, es[1].index + es[1].raw.length)).toBe("![[Images/b.jpg|Sea|480]]");
  });

  it("changes, swaps and removes one embed (a name and its path are the same image)", () => {
    const body = "Top\n![[x.jpg|Sea]]\nmid ![[Images/x.jpg]] end\nlast";
    expect(changeImage(body, "Images/x.jpg", { width: 240 })).toBe("Top\n![[x.jpg|Sea|240]]\nmid ![[Images/x.jpg]] end\nlast");
    expect(changeImage(body, "x.jpg", { alt: undefined, width: 480 }, 1)).toBe("Top\n![[x.jpg|Sea]]\nmid ![[Images/x.jpg|480]] end\nlast");
    expect(changeImage(body, "x.jpg", { width: undefined })).toBe(body);
    expect(swapImage(body, "x.jpg", "y.png")).toBe("Top\n![[y.png|Sea]]\nmid ![[Images/x.jpg]] end\nlast");
    expect(removeImage(body, "x.jpg")).toBe("Top\nmid ![[Images/x.jpg]] end\nlast");
    expect(removeImage(body, "x.jpg", 1)).toBe("Top\n![[x.jpg|Sea]]\nmid  end\nlast");
    expect(removeImage("only ![[z.png]]", "q.png")).toBe("only ![[z.png]]");
  });

  it("appends embeds on their own lines", () => {
    expect(appendImages("", ["![[a.png]]"])).toBe("![[a.png]]\n");
    expect(appendImages("Text\n\n", ["![[a.png]]", "![[b.png]]"])).toBe("Text\n\n![[a.png]]\n![[b.png]]\n");
  });
});

describe("finding the file", () => {
  const paths = ["Images/a.jpg", "Trips/a.jpg", "Trips/b.PNG", "Images/sub/c.gif"];
  it("takes the path, then Images/, then the name anywhere", () => {
    expect(imagePathOf("Trips/a.jpg", paths)).toBe("Trips/a.jpg");
    expect(imagePathOf("a.jpg", paths)).toBe("Images/a.jpg");
    expect(imagePathOf("b.png", paths)).toBe("Trips/b.PNG");
    expect(imagePathOf("c.gif", paths)).toBe("Images/sub/c.gif");
    expect(imagePathOf("none.jpg", paths)).toBeUndefined();
  });
});

describe("preparing", () => {
  it("fits inside the square, never larger", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 2400, height: 1800 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1800, height: 2400 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("chooses the format", () => {
    expect(outputType("image/gif", false)).toBe("image/gif");
    expect(outputType("image/png", false)).toBe("image/png");
    expect(outputType("image/webp", true)).toBe("image/png");
    expect(outputType("image/webp", false)).toBe("image/jpeg");
    expect(outputType("image/heic", false)).toBe("image/jpeg");
    expect(outputType("image/jpeg", false)).toBe("image/jpeg");
  });
});
