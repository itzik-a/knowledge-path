import { describe, expect, it } from "vitest";
import { cloudLang, listVoices, rankVoices, setFetchForTests, synth } from "../src/lib/cloudTts";

const RAW = [
  { name: "he-IL-Standard-A", languageCodes: ["he-IL"], ssmlGender: "FEMALE" },
  { name: "he-IL-Wavenet-B", languageCodes: ["he-IL"], ssmlGender: "MALE" },
  { name: "he-IL-Chirp3-HD-Charon", languageCodes: ["he-IL"], ssmlGender: "MALE" },
  { name: "he-IL-Chirp3-HD-Leda", languageCodes: ["he-IL"], ssmlGender: "FEMALE" },
  { name: "en-US-Chirp3-HD-Leda", languageCodes: ["en-US"], ssmlGender: "FEMALE" },
];

describe("Google voices", () => {
  it("ranks Chirp 3 HD first, keeps only the language, labels them", () => {
    const v = rankVoices(RAW, "he-IL");
    expect(v.map((x) => x.name)).toEqual(["he-IL-Chirp3-HD-Leda", "he-IL-Chirp3-HD-Charon", "he-IL-Wavenet-B", "he-IL-Standard-A"]);
    expect(v[0].label).toBe("Leda · Chirp 3 HD, female");
    expect(v[2].label).toBe("Wavenet B · WaveNet, male");
  });
  it("uses Google's codes for Arabic and Chinese", () => {
    expect(cloudLang("ar-SA")).toBe("ar-XA");
    expect(cloudLang("zh-CN")).toBe("cmn-CN");
    expect(cloudLang("pt-PT")).toBe("pt-PT");
    expect(cloudLang("he-IL")).toBe("he-IL");
  });
  it("lists voices and synthesises with the key, then serves the clip it's already fetching", async () => {
    const calls: { url: string; body?: string }[] = [];
    setFetchForTests((async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body as string | undefined });
      const data = url.includes("/voices") ? { voices: RAW } : { audioContent: btoa("ID3fake") };
      return new Response(JSON.stringify(data), { status: 200 });
    }) as typeof fetch);
    const voices = await listVoices("he-IL", "K123");
    expect(voices[0].name).toBe("he-IL-Chirp3-HD-Leda");
    expect(calls[0].url).toBe("https://texttospeech.googleapis.com/v1/voices?languageCode=he-IL&key=K123");
    await listVoices("he-IL", "K123");
    expect(calls).toHaveLength(1);

    const [a, b] = await Promise.all([
      synth("שלום עולם", "he-IL", "he-IL-Chirp3-HD-Leda", "K123"),
      synth("שלום עולם", "he-IL", "he-IL-Chirp3-HD-Leda", "K123"),
    ]);
    expect(new TextDecoder().decode(a)).toBe("ID3fake");
    expect(b).toBe(a);
    expect(calls).toHaveLength(2);
    expect(calls[1].url).toBe("https://texttospeech.googleapis.com/v1/text:synthesize?key=K123");
    expect(JSON.parse(calls[1].body!)).toEqual({
      input: { text: "שלום עולם" }, voice: { languageCode: "he-IL", name: "he-IL-Chirp3-HD-Leda" }, audioConfig: { audioEncoding: "MP3" },
    });
  });
  it("passes Google's error message on", async () => {
    setFetchForTests((async () => new Response(JSON.stringify({ error: { message: "API key not valid." } }), { status: 400 })) as unknown as typeof fetch);
    await expect(synth("x", "ar-SA", "ar-XA-Chirp3-HD-Aoede", "bad")).rejects.toThrow("API key not valid.");
  });
});
