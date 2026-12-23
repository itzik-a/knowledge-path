/* Google (PLAN.md §29, §45; src/lib/cloudTts.ts, src/lib/translate.ts): Vault & settings → Google: the voices (the switch, the key, a voice for
   English and Hebrew with a sample, this month's characters, clearing the saved clips), translation for the word drawer (its switch, the language,
   Test, this month's characters), and the voice pickers in the Aa panel while voices are on. */
import { useEffect, useRef, useState } from "react";
import { clearClips, listVoices, playCloud, setGoogleKey, setGooglePrefs, stopCloud, useGoogleChars, useGoogleKey, useGooglePrefs, cloudLang, type CloudVoice } from "../lib/cloudTts";
import { showToast } from "../lib/toast";
import { IconPlay, IconStop } from "./Icons";
import { Field, How, Select, Switch } from "./ui";
import { LANGS } from "../../shared/words.ts";
import { setTranslateInto, translateWord, useTranslateChars, useTranslateInto } from "../lib/translate";

const TESTED = [["en-US", "English"], ["he-IL", "Hebrew"]] as const;
/** What a voice's sample says, per Google language code. */
const SAMPLE: Record<string, string> = {
  "en-US": "This is how your notes will sound when they're read aloud.",
  "he-IL": "כך יישמעו הפתקים שלך כשהם מוקראים בקול.",
};

/** ▶ plays the sample in the voice chosen now (the clip is kept, so it's paid for once); ■ stops it. One at a time:
    `playCloud` stops any other clip, which resolves false and puts its button back to ▶. */
function SampleButton({ tag, label }: { tag: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  busyRef.current = busy;
  useEffect(() => () => { if (busyRef.current) stopCloud(); }, []);
  const play = () => {
    if (busy) { stopCloud(); setBusy(false); return; }
    setBusy(true);
    playCloud(SAMPLE[cloudLang(tag)] ?? SAMPLE["en-US"], tag, 1)
      .catch((e: Error) => showToast(`The sample couldn't play: ${e.message}`))
      .finally(() => setBusy(false));
  };
  return (
    <button type="button" className="icon-btn" aria-label={busy ? `Stop the ${label} sample` : `Play a ${label} sample`} title={busy ? "Stop" : "Play a sample"} onClick={play}>
      {busy ? <IconStop width={18} height={18} /> : <IconPlay width={18} height={18} />}
    </button>
  );
}

/** One language's Google voice: Google's best unless one is chosen on this device, with a sample to hear it. */
export function GoogleVoicePick({ tag, label }: { tag: string; label: string }) {
  const key = useGoogleKey();
  const p = useGooglePrefs();
  const [voices, setVoices] = useState<CloudVoice[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    let on = true;
    setErr("");
    listVoices(tag, key).then((v) => { if (on) setVoices(v); }, (e: Error) => { if (on) { setVoices([]); setErr(e.message); } });
    return () => { on = false; };
  }, [tag, key]);
  const code = cloudLang(tag);
  if (err) return <span className="muted small">{label}: {err}</span>;
  if (!voices) return <span className="muted small">{label}: loading Google's voices…</span>;
  if (!voices.length) return <span className="muted small">{label}: Google has no voice</span>;
  return (
    <div className="voice-row">
      <Select<string> label={label} value={p.voice[code] ?? ""} onChange={(v) => { stopCloud(); setGooglePrefs({ voice: { [code]: v } }); }}
        options={[{ id: "", label: `Best: ${voices[0].label}` }, ...voices.map((v) => ({ id: v.name, label: v.label }))]} />
      <SampleButton key={p.voice[code] ?? ""} tag={tag} label={label} />
    </div>
  );
}

/** Vault & settings → Google: the voices. */
export function GoogleVoicesSection() {
  const key = useGoogleKey();
  const p = useGooglePrefs();
  const chars = useGoogleChars();
  const [v, setV] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const test = async (k: string, turnOn = false) => {
    setBusy(true); setNote("");
    try {
      const found = await Promise.all(TESTED.map(async ([tag, name]) => {
        const best = (await listVoices(tag, k))[0];
        return `${name}: ${best ? best.label : "no voice"}`;
      }));
      if (turnOn) setGooglePrefs({ on: true });
      setNote(`Connected. Best voices: ${found.join(" · ")}.`);
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="dlg-section" aria-labelledby="voices-title">
      <h3 id="voices-title">Google voices</h3>
      <p className="muted small">Google's most natural voices (Chirp 3 HD) for Listen and Say it, with your own Google Cloud key. Off: this device's own voices.</p>
      <How label="Privacy and cost">
        <p>While it's on, the text being read goes from here to Google; locked notes and Finance are never read aloud.</p>
        <p>It's billed to your Google Cloud account past Google's monthly free allowance. Each clip is kept on this device, so a paragraph is paid for once. When Google can't be reached, the device's voice reads.</p>
      </How>
      <label className="switch-row">
        <Switch on={p.on && !!key} onChange={(on) => setGooglePrefs({ on })} label="Use Google voices on this device" />
        Use Google voices on this device{!key && <span className="muted small"> (add a key first)</span>}
      </label>
      {key ? (
        <>
          <p className="small">A key is set (…{key.slice(-4)}) · this month from this device {chars.toLocaleString()} characters sent to Google</p>
          <div className="btn-row">
            <button type="button" className="btn sm" disabled={busy} onClick={() => void test(key)}>{busy ? "Testing…" : "Test"}</button>
            <button type="button" className="btn ghost sm" onClick={() => void clearClips().then(() => showToast("Saved clips cleared on this device"))}>Clear saved clips</button>
            <button type="button" className="btn ghost sm danger-text" onClick={() => { setGoogleKey(null); setNote(""); }}>Remove the key</button>
          </div>
          <div className="voice-picks">
            {TESTED.map(([tag, name]) => (
              <div key={tag} className="field"><span className="field-label">{name} voice</span><GoogleVoicePick tag={tag} label={`${name} voice`} /></div>
            ))}
          </div>
          <p className="muted small">Most natural first (Chirp 3 HD). Words in other languages use Google's best voice. The voices are this device's; the Aa panel has them too.</p>
        </>
      ) : (
        <>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); const k = v.trim(); if (k) { setGoogleKey(k); setV(""); void test(k, true); } }}>
            <Field label="Google Cloud API key">
              <input className="text-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="AIza…" value={v} onChange={(e) => setV(e.target.value)} />
            </Field>
            <div className="btn-row"><button className="btn primary sm" type="submit" disabled={!v.trim()}>Save</button></div>
          </form>
          <How label="Getting a key">
            <p>The same key as Language Path works. Otherwise, in the Google Cloud console: turn on the Cloud Text-to-Speech API, create an API key under Credentials and restrict it to that API and the website minervault-hub.pages.dev (and any other app that uses the same key).</p>
            <p>The key stays on this device (not in the vault, not synced).</p>
          </How>
        </>
      )}
      <div className="btn-row">
        <a className="btn ghost sm" href="https://console.cloud.google.com/apis/library/texttospeech.googleapis.com" target="_blank" rel="noopener">Cloud Text-to-Speech API</a>
        <a className="btn ghost sm" href="https://cloud.google.com/text-to-speech/pricing" target="_blank" rel="noopener">Pricing and free allowance</a>
      </div>
      {note && <p className="small" role="status">{note}</p>}
    </section>
  );
}

/** Translation in the word drawer (PLAN.md §45): Google Translate with the same key, only the selected word sent. */
export function GoogleTranslateSection() {
  const key = useGoogleKey();
  const p = useGooglePrefs();
  const into = useTranslateInto();
  const chars = useTranslateChars();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const on = !!key && p.translate !== false;
  const test = async () => {
    setBusy(true); setNote("");
    try {
      const t = await translateWord(into === "en" ? "שלום" : "library");
      setNote(`Connected: “${into === "en" ? "שלום" : "library"}” is “${t.text}”.`);
    } catch (e) { setNote((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section className="dlg-section" aria-labelledby="translate-title">
      <h3 id="translate-title">Translation</h3>
      <p className="muted small">Selecting one word in a book, a PDF or an article opens a drawer with its meaning from Wiktionary and, with this on, its translation from Google Translate.</p>
      <How label="Privacy and cost">
        <p>Only the selected word goes to Google, never the sentence or the page; locked files have no drawer. The Cloud Translation API is billed past its free 500,000 characters a month; a word is a few characters.</p>
      </How>
      <label className="switch-row">
        <Switch on={on} onChange={(v) => setGooglePrefs({ translate: v })} label="Translate words on this device" />
        Translate words on this device{!key && <span className="muted small"> (add a key above first)</span>}
      </label>
      <Field label="Translate into">
        <Select value={into} onChange={setTranslateInto} label="Translate into" options={LANGS.map((l) => ({ id: l.code, label: l.name }))} />
      </Field>
      <p className="muted small">The same on every device. A word already in this language goes into English.</p>
      {on && (
        <>
          <p className="small">This month from this device {chars.toLocaleString()} characters translated</p>
          <div className="btn-row">
            <button type="button" className="btn sm" disabled={busy} onClick={() => void test()}>{busy ? "Testing…" : "Test"}</button>
            <a className="btn ghost sm" href="https://console.cloud.google.com/apis/library/translate.googleapis.com" target="_blank" rel="noopener">Cloud Translation API</a>
          </div>
        </>
      )}
      {note && <p className="small" role="status">{note}</p>}
    </section>
  );
}
