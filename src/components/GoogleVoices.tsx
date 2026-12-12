/* Google voices (PLAN.md §29, src/lib/cloudTts.ts): Vault & settings → Voices (the switch, the key, this month's
   characters, clearing the saved clips) and the Google voice pickers the Aa panel shows while it's on. */
import { useEffect, useState } from "react";
import { clearClips, listVoices, setGoogleKey, setGooglePrefs, useGoogleChars, useGoogleKey, useGooglePrefs, cloudLang, type CloudVoice } from "../lib/cloudTts";
import { showToast } from "../lib/toast";
import { Field, Select, Switch } from "./ui";

const TESTED = [["en-US", "English"], ["he-IL", "Hebrew"]] as const;

/** One language's Google voice: Google's best unless one is chosen on this device. */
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
    <Select<string> label={label} value={p.voice[code] ?? ""} onChange={(v) => setGooglePrefs({ voice: { [code]: v } })}
      options={[{ id: "", label: `Best: ${voices[0].label}` }, ...voices.map((v) => ({ id: v.name, label: v.label }))]} />
  );
}

/** Vault & settings → Voices. */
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
      <p className="muted small">
        Google's most natural voices (Chirp 3 HD where a language has them) for Listen and for Say it on words, instead of
        this device's own. It uses your own Google Cloud API key, billed to your account past Google's monthly free
        allowance. While it's on, the text being read goes from here to Google; locked notes and Finance are never read
        aloud. Each clip is kept on this device, so a paragraph is paid for once. Switched off, or when Google can't be
        reached, the device's voice reads, sending nothing anywhere.
      </p>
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
          <p className="muted small">Each language's voice is chosen in the <b>Aa</b> panel while Google voices are on; words in other languages use Google's best.</p>
        </>
      ) : (
        <>
          <form className="form-grid" onSubmit={(e) => { e.preventDefault(); const k = v.trim(); if (k) { setGoogleKey(k); setV(""); void test(k, true); } }}>
            <Field label="Google Cloud API key">
              <input className="text-input" type="password" autoComplete="off" autoCapitalize="off" spellCheck={false} placeholder="AIza…" value={v} onChange={(e) => setV(e.target.value)} />
            </Field>
            <div className="btn-row"><button className="btn primary sm" type="submit" disabled={!v.trim()}>Save</button></div>
          </form>
          <p className="muted small">
            The same key as Language Path works. Otherwise, in the Google Cloud console: turn on the Cloud Text-to-Speech
            API, create an API key under Credentials and restrict it to that API and the website itzik-a.github.io. The key
            stays on this device (not in the vault, not synced).
          </p>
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
