import { describe, expect, it } from "vitest";
import { decryptText, encryptText, openFile, passKeysOf, sealFile } from "../shared/private.ts";
import { newFilesKey, unwrapKey } from "../shared/attachments.ts";

// PLAN.md §43, milestone 169: the passphrase is kept as keys; they must open what the typed passphrase made and the other way round.
describe("a passphrase kept as keys", () => {
  it("opens what the typed passphrase encrypted, and the other way round", async () => {
    const keys = await passKeysOf("correct horse");
    const a = await encryptText("from the typed one", "correct horse");
    expect(await decryptText(a, keys)).toBe("from the typed one");
    const b = await encryptText("from the keys", keys);
    expect(await decryptText(b, "correct horse")).toBe("from the keys");
    expect(await decryptText(b, "wrong")).toBeNull();
    expect(await decryptText(b, await passKeysOf("wrong"))).toBeNull();
  });
  it("keeps nothing quick to try guesses on: only the slow key", async () => {
    const keys = await passKeysOf("pw");
    expect(Object.keys(keys).sort()).toEqual(["id", "pbkdf2"]);
    expect(keys.pbkdf2.extractable).toBe(false);
  });
  it("seals and opens whole notes and the files key", async () => {
    const keys = await passKeysOf("pw");
    const note = "---\ntitle: \"Mine\"\nprivate: true\n---\nSecret body\n";
    const sealed = await sealFile(note, keys);
    expect(sealed).not.toContain("Secret body");
    expect(await openFile(sealed, "pw")).toBe(note);
    const { entry } = await newFilesKey(keys);
    expect(await unwrapKey(entry, "pw")).not.toBeNull();
    expect(await unwrapKey(entry, await passKeysOf("other"))).toBeNull();
  });
});
