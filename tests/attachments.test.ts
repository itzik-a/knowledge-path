/* Locked files: the files key, a file's encryption, and the embeds in a note. */
import { describe, expect, it } from "vitest";
import {
  appendAttachments, attachmentEmbeds, fileKind, isAttachmentPath, keyIdOf, keysFile, keysOf, newAttachmentPath, newFilesKey,
  openBytes, removeAttachmentEmbed, rewrapKeys, sealBytes, unwrapKey,
} from "../shared/attachments.ts";

describe("the files key", () => {
  it("is wrapped with the passphrase and opens only with it", async () => {
    const { entry, key } = await newFilesKey("correct horse");
    expect(entry.id).toMatch(/^[0-9a-f]{16}$/);
    const opened = await unwrapKey(entry, "correct horse");
    expect(opened).not.toBeNull();
    expect(await unwrapKey(entry, "wrong horse")).toBeNull();
    // the unwrapped key opens what the original sealed
    const sealed = await sealBytes(new Uint8Array([1, 2, 3]), { name: "a.bin", type: "", size: 3 }, key, entry.id);
    expect((await openBytes(sealed, opened!))?.bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("re-wraps with a new passphrase, and refuses when the old one is wrong", async () => {
    const { entry } = await newFilesKey("old pass");
    expect(await rewrapKeys([entry], "not it", "new pass")).toBeNull();
    const [next] = (await rewrapKeys([entry], "old pass", "new pass"))!;
    expect(next.id).toBe(entry.id);
    expect(await unwrapKey(next, "new pass")).not.toBeNull();
    expect(await unwrapKey(next, "old pass")).toBeNull();
  });

  it("writes one key a line and reads back only well-formed keys", () => {
    const keys = [{ id: "0123456789abcdef", key: "QUJD" }, { id: "fedcba9876543210", key: "REVG" }];
    const text = keysFile(keys);
    expect(text.split("\n")).toHaveLength(5);
    expect(keysOf(text)).toEqual(keys);
    expect(keysOf('{"keys":[{"id":"short","key":"x"},{"id":"0123456789abcdef","key":"QUJD"}]}')).toEqual([keys[0]]);
    expect(keysOf("not json")).toEqual([]);
    expect(keysOf(undefined)).toEqual([]);
  });
});

describe("a file", () => {
  it("round-trips its name, type and bytes, Hebrew names included", async () => {
    const { entry, key } = await newFilesKey("pw");
    const bytes = Uint8Array.from({ length: 70_000 }, (_, i) => (i * 31) & 255);
    const sealed = await sealBytes(bytes, { name: "דרכון passport.pdf", type: "application/pdf", size: bytes.length }, key, entry.id);
    expect(keyIdOf(sealed)).toBe(entry.id);
    const out = await openBytes(sealed, key);
    expect(out?.meta).toEqual({ name: "דרכון passport.pdf", type: "application/pdf", size: 70_000 });
    expect(out?.bytes).toEqual(bytes);
  });

  it("hides the name: the sealed bytes don't contain it", async () => {
    const { entry, key } = await newFilesKey("pw");
    const sealed = await sealBytes(new TextEncoder().encode("secret text"), { name: "bank-statement.txt", type: "text/plain", size: 11 }, key, entry.id);
    const asText = new TextDecoder("latin1").decode(sealed);
    expect(asText).not.toContain("bank-statement");
    expect(asText).not.toContain("secret text");
  });

  it("opens nothing with another key or after a changed byte (the header included)", async () => {
    const a = await newFilesKey("pw"), b = await newFilesKey("pw");
    const sealed = await sealBytes(new Uint8Array([9, 9, 9]), { name: "x", type: "", size: 3 }, a.key, a.entry.id);
    expect(await openBytes(sealed, b.key)).toBeNull();
    for (const at of [5, 14, 30]) {
      const bad = sealed.slice();
      bad[at] ^= 1;
      expect(await openBytes(bad, a.key)).toBeNull();
    }
    expect(keyIdOf(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(await openBytes(new Uint8Array(100), a.key)).toBeNull();
  });

  it("gives each file the viewer it needs", () => {
    expect(fileKind({ name: "scan.JPG", type: "" })).toBe("image");
    expect(fileKind({ name: "x", type: "image/png" })).toBe("image");
    expect(fileKind({ name: "contract.pdf", type: "" })).toBe("pdf");
    expect(fileKind({ name: "notes.txt", type: "" })).toBe("text");
    expect(fileKind({ name: "The Three-Body Problem.epub.zip", type: "application/zip" })).toBe("epub");
    expect(fileKind({ name: "book.epub", type: "" })).toBe("epub");
    expect(fileKind({ name: "data.csv", type: "text/csv" })).toBe("text");
    expect(fileKind({ name: "sheet.xlsx", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })).toBe("other");
  });
});

describe("embeds in a note", () => {
  it("are found once each, in order, with a random path that says nothing", () => {
    const p = newAttachmentPath();
    expect(isAttachmentPath(p)).toBe(true);
    expect(isAttachmentPath("Attachments/passport.pdf")).toBe(false);
    const body = "Intro\n\n![[Attachments/aaaaaaaaaaaa.enc]]\ntext ![[Attachments/bbbbbbbbbbbb.enc]] and ![[Attachments/aaaaaaaaaaaa.enc]]\n![[Sketch.svg]]";
    expect(attachmentEmbeds(body)).toEqual(["Attachments/aaaaaaaaaaaa.enc", "Attachments/bbbbbbbbbbbb.enc"]);
  });

  it("are added at the end on their own lines and removed with their line", () => {
    const a = "Attachments/aaaaaaaaaaaa.enc", b = "Attachments/bbbbbbbbbbbb.enc";
    expect(appendAttachments("", [a])).toBe(`![[${a}]]\n`);
    const body = appendAttachments("My passport\n\n", [a, b]);
    expect(body).toBe(`My passport\n\n![[${a}]]\n![[${b}]]\n`);
    expect(removeAttachmentEmbed(body, a)).toBe(`My passport\n\n![[${b}]]\n`);
    expect(removeAttachmentEmbed(`See ![[${a}]] here`, a)).toBe("See  here");
  });
});
