/* The Claude key for this device (src/lib/claude.ts): the sheet (`{ kind: "claudeKey" }`) and the Claude section of
   Vault & settings. */
import { useRef, useState } from "react";
import { setClaudeKey, useClaudeKey, useSpentHere } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { Field, Sheet, closeSheet } from "./ui";

const USES = "Explain on a selected passage, and Nutrition's estimate of a meal described in words";

export function ClaudeKeySheet({ onClose }: { onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const key = useClaudeKey();
  const [v, setV] = useState("");
  return (
    <Sheet title="Claude key" onClose={onClose}>
      <div ref={box} className="form-grid">
        <p className="small">For asking Claude straight from this device: {USES}. Answers come in seconds instead of a minute through the vault. The key stays on this device (not in the vault, not synced); only what you ask about goes from here to Anthropic.</p>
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
  return (
    <section className="dlg-section" aria-labelledby="claude-title">
      <h3 id="claude-title">Claude on this device</h3>
      <p className="muted small">A Claude key on this device lets the app ask Claude directly: {USES}. Without one, those that can go through the vault's Action (a minute or two); locked notes never do.</p>
      <p className="small">{key ? <>A key is set (…{key.slice(-4)}) · this month from this device ${spent < 0.01 && spent > 0 ? spent.toFixed(4) : spent.toFixed(2)}</> : "No key on this device."}</p>
      <button type="button" className="btn sm" onClick={() => openSheet({ kind: "claudeKey" })}>{key ? "Change the key" : "Add a key"}</button>
    </section>
  );
}
