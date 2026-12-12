/* The Claude key for this device (src/lib/claude.ts): the sheet (`{ kind: "claudeKey" }`) and the Claude page of
   Vault & settings, with the model each feature uses, grouped (one choice for all devices, in .hub/settings.json). */
import { useRef, useState } from "react";
import { FEATURES, MODELS, defaultModelFor, modelFor, setClaudeKey, setModelFor, useClaudeKey, useModelFor, useSpentHere, type ClaudeFeature } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { useSettings } from "../state/settings";
import { Field, How, Select, Sheet, closeSheet } from "./ui";

const USES = "Ask questions about everything in the vault, Explain on a selected passage, flashcards Claude writes from a page, Ask Claude for a recipe, in Nutrition the estimate of a meal described in words and looking up a food's label (a photo, or the web), and turning handwriting in sketches into text";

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

/** The model choices grouped by what they're for (every feature in FEATURES is in one). */
const GROUPS: { title: string; ids: ClaudeFeature[] }[] = [
  { title: "Reading and asking", ids: ["ask", "note", "explain", "summary", "cards", "words"] },
  { title: "Making things", ids: ["profile", "explore", "roadmap", "recipe", "recipePage"] },
  { title: "Food", ids: ["estimate", "food"] },
  { title: "Tools", ids: ["handwriting", "clip"] },
];

/** Vault & settings → Claude: this device's key, what it spent this month, and the model per feature. */
export function ClaudeSection() {
  const key = useClaudeKey();
  const spent = useSpentHere();
  const settings = useSettings();
  const changed = FEATURES.filter((f) => modelFor(f.id, settings) !== defaultModelFor(f.id)).length;
  const grouped = new Set(GROUPS.flatMap((g) => g.ids));
  const groups = [...GROUPS, { title: "Other", ids: FEATURES.map((f) => f.id).filter((id) => !grouped.has(id)) }].filter((g) => g.ids.length);
  return (
    <>
      <section className="dlg-section" aria-labelledby="claude-title">
        <h3 id="claude-title">Claude on this device</h3>
        <p className="muted small">The app asks Claude straight from this device with its own key; only what you ask about goes to Anthropic.</p>
        <How><p>With a key here: {USES}.</p><p>They work only with a key on this device; nothing is sent through the vault. The key isn't synced: add it on each device.</p></How>
        <p className="small">{key ? <>A key is set (…{key.slice(-4)}) · this month from this device ${spent < 0.01 && spent > 0 ? spent.toFixed(4) : spent.toFixed(2)}</> : "No key on this device."}</p>
        <button type="button" className="btn sm" onClick={() => openSheet({ kind: "claudeKey" })}>{key ? "Change the key" : "Add a key"}</button>
      </section>
      <section className="dlg-section" aria-labelledby="models-title">
        <h3 id="models-title">Models</h3>
        <p className="muted small">{MODELS.map((m) => `${m.label}: ${m.hint}`).join(" · ")}. The same on every device.</p>
        <p className="small">{changed ? `${changed} of ${FEATURES.length} features on a model of your choice, the rest on their defaults` : `All ${FEATURES.length} features on their default models`}</p>
        <How label="Choose the model for each feature">
          {groups.map((g) => (
            <div key={g.title} className="claude-models">
              <span className="field-label">{g.title}</span>
              {g.ids.map((id) => <ModelRow key={id} feature={id} label={FEATURES.find((f) => f.id === id)?.label ?? id} />)}
            </div>
          ))}
        </How>
      </section>
    </>
  );
}

function ModelRow({ feature, label }: { feature: ClaudeFeature; label: string }) {
  const model = useModelFor(feature);
  const def = defaultModelFor(feature);
  return (
    <label className="claude-model-row">
      <span className="small">{label}{model !== def && <span className="muted"> · default {MODELS.find((m) => m.id === def)?.label}</span>}</span>
      <Select<string> label={`Model for ${label}`} value={model} onChange={(id) => setModelFor(feature, id)}
        options={MODELS.map((m) => ({ id: m.id, label: m.label }))} />
    </label>
  );
}
