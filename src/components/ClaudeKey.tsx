/* The Claude key for this device (src/lib/claude.ts): the sheet (`{ kind: "claudeKey" }`) and the Claude section of
   Vault & settings, with the model each feature uses (one choice for all devices, in .hub/settings.json). */
import { useRef, useState } from "react";
import { FEATURES, MODELS, setClaudeKey, setModelFor, useClaudeKey, useModelFor, useSpentHere, type ClaudeFeature } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { Field, Seg, Sheet, Switch, closeSheet } from "./ui";
import { setSketchReading, useSketchReading } from "../state/settings";

const USES = "Explain on a selected passage, Ask Claude for a recipe, in Nutrition the estimate of a meal described in words and looking up a food's label (a photo, or the web), and reading handwriting in sketches";

export function ClaudeKeySheet({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useClaudeKey();
  const [v, setV] = useState("");
  return (
    <Sheet title="Claude key" onClose={onClose}>
      <div ref={box} className="form-grid">
        <p className="small">For asking Claude straight from this device: {USES}. The key stays on this device (not in the vault, not synced); only what you ask about goes from here to Anthropic.</p>
        <p className="muted small">Make a key in the Claude Console (console.anthropic.com → API keys).</p>
        {key ? <p className="small">A key is set (…{key.slice(-4)}).</p> : null}
        <Field label={key ? "Replace it" : "Key"}>
          <input className="text-input" type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder="sk-ant-…" data-autofocus />
        </Field>
        <div className="btn-row">
          <button type="button" className="btn primary sm" disabled={!v.trim()} onClick={() => { setClaudeKey(v); closeSheet(box.current); }}>Save</button>
          {key && <button type="button" className="btn ghost sm danger-text" onClick={() => { setClaudeKey(null); closeSheet(box.current); }}>Remove the key</button>}
        </div>
      </div>
    </Sheet>
  );
}

/** Vault & settings → Claude: this device's key and what it spent this month. */
export function ClaudeSection() {
  const key = useClaudeKey();
  const spent = useSpentHere();
  const readSketches = useSketchReading();
  return (
    <section className="dlg-section" aria-labelledby="claude-title">
      <h3 id="claude-title">Claude on this device</h3>
      <p className="muted small">A Claude key on this device lets the app ask Claude directly: {USES}. They work only with a key here; nothing is sent through the vault.</p>
      <p className="small">{key ? <>A key is set (…{key.slice(-4)}) · this month from this device ${spent < 0.01 && spent > 0 ? spent.toFixed(4) : spent.toFixed(2)}</> : "No key on this device."}</p>
      <button type="button" className="btn sm" onClick={() => openSheet({ kind: "claudeKey" })}>{key ? "Change the key" : "Add a key"}</button>
      <div className="claude-models">
        <span className="field-label">Model</span>
        {FEATURES.map((f) => <ModelRow key={f.id} feature={f.id} label={f.label} />)}
        <p className="muted small">{MODELS.map((m) => `${m.label}: ${m.hint}`).join(" · ")}. The same on every device (the key stays on each).</p>
      </div>
      <label className="switch-row"><Switch on={readSketches} onChange={setSketchReading} label="Read sketches for search" /> Read the handwriting in sketches for search</label>
      <p className="muted small">After Done, a sketch's writing is read once (Handwriting's model, from a device with a key) and kept in its file, so search finds the note it's in. Never for a sketch in a locked note. The lasso's To text works either way.</p>
    </section>
  );
}

function ModelRow({ feature, label }: { feature: ClaudeFeature; label: string }) {
  const model = useModelFor(feature);
  return (
    <div className="claude-model-row">
      <span className="small">{label}</span>
      <Seg<string> label={`Model for ${label}`} value={model} onChange={(id) => setModelFor(feature, id)} options={MODELS.map((m) => ({ id: m.id, label: m.label }))} />
    </div>
  );
}
