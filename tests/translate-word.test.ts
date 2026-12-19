import { describe, expect, it } from "vitest";
import { setGoogleKey } from "../src/lib/cloudTts";
import { setTranslateFetchForTests, translateWord, TranslateError } from "../src/lib/translate";

/* The word drawer's translation (src/lib/translate.ts, PLAN.md §45) against a stand-in Google Translate. */
describe("translateWord", () => {
  it("asks for one word without a key: says where to add one", async () => {
    setGoogleKey(null);
    await expect(translateWord("skill")).rejects.toBeInstanceOf(TranslateError);
  });
  it("sends only the word with the key, into Hebrew; a Hebrew word into English; answers are kept", async () => {
    setGoogleKey("AIzaTest");
    const calls: { url: string; body: { q: string; target: string; format: string } }[] = [];
    setTranslateFetchForTests((async (url: string, init?: RequestInit) => {
      const body = JSON.parse(init!.body as string) as { q: string; target: string; format: string };
      calls.push({ url, body });
      const text = body.q === "skill" ? "מיומנות" : "peace &amp; quiet";
      return new Response(JSON.stringify({ data: { translations: [{ translatedText: text, detectedSourceLanguage: body.q === "skill" ? "en" : "iw" }] } }), { status: 200 });
    }) as typeof fetch);
    expect(await translateWord("skill")).toEqual({ text: "מיומנות", from: "en", to: "he" });
    expect(calls[0].url).toBe("https://translation.googleapis.com/language/translate/v2?key=AIzaTest");
    expect(calls[0].body).toEqual({ q: "skill", target: "he", format: "text" });
    const he = await translateWord("שקט");
    expect(he.to).toBe("en");
    expect(he.text).toBe("peace & quiet");
    await translateWord("skill");
    expect(calls).toHaveLength(2);
  });
  it("turns Google's errors into what to do", async () => {
    setGoogleKey("AIzaTest");
    setTranslateFetchForTests((async () => new Response(JSON.stringify({ error: { code: 403, message: "Cloud Translation API has not been used in project 1 before or it is disabled.", status: "PERMISSION_DENIED" } }), { status: 403 })) as typeof fetch);
    const e = await translateWord("ridge").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(TranslateError);
    expect((e as Error).message).toMatch(/Cloud Translation API/);
  });
});
