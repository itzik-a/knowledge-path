/* Look up a product in the My food sheet (src/state/foodLookup.ts): search Open Food Facts by name or barcode, or let
   Claude read a photo of the label or find it on the web; what's found fills the form below it to check. */
import { useEffect, useRef, useState } from "react";
import { textDir } from "../../lib/dir";
import { modelName, useClaudeKey, useModelFor } from "../../lib/claude";
import { openSheet } from "../../lib/sheets";
import { findOnWeb, foundFromOff, isBarcode, readLabelPhoto, searchProducts, type Found, type Hit } from "../../state/foodLookup";
import { IconCamera, IconSearch, IconSpark } from "../Icons";
import { fmtAmount } from "./parts";

type St =
  | { kind: "idle" }
  | { kind: "searching" }
  | { kind: "hits"; hits: Hit[]; q: string }
  | { kind: "claude"; step: string }
  | { kind: "error"; message: string; hits?: Hit[]; q?: string };

const money = (usd: number) => `$${usd < 0.01 ? usd.toFixed(3) : usd.toFixed(2)}`;

export function FoodLookup({ initial, onFound }: { initial: string; onFound: (f: Found) => void }) {
  const key = useClaudeKey();
  const model = useModelFor("food");
  const [q, setQ] = useState(initial);
  const [st, setSt] = useState<St>({ kind: "idle" });
  const ac = useRef<AbortController | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const start = () => { ac.current?.abort(); const c = new AbortController(); ac.current = c; return c; };
  const stop = () => { ac.current?.abort(); setSt({ kind: "idle" }); };

  const search = async () => {
    const text = q.trim();
    if (!text) return;
    const c = start();
    setSt({ kind: "searching" });
    try {
      const hits = await searchProducts(text, c.signal);
      if (!c.signal.aborted) setSt({ kind: "hits", hits, q: text });
    } catch (e) { if (!c.signal.aborted) setSt({ kind: "error", message: (e as Error).message }); }
  };
  const pick = async (h: Hit, query: string) => {
    const c = start();
    setSt({ kind: "searching" });
    try {
      const f = await foundFromOff(h, query, c.signal);
      if (!c.signal.aborted) { setSt({ kind: "idle" }); onFound(f); }
    } catch (e) { if (!c.signal.aborted) setSt({ kind: "error", message: (e as Error).message }); }
  };
  const viaClaude = async (run: (signal: AbortSignal) => Promise<Found>, step: string) => {
    const c = start();
    const prev = st.kind === "hits" ? st : undefined;
    setSt({ kind: "claude", step });
    try {
      const f = await run(c.signal);
      if (!c.signal.aborted) { setSt({ kind: "idle" }); onFound(f); }
    } catch (e) { if (!c.signal.aborted) setSt({ kind: "error", message: (e as Error).message, hits: prev?.hits, q: prev?.q }); }
  };
  const photo = (f: File | undefined) => { if (f) void viaClaude((s) => readLabelPhoto(f, q.trim(), s), "Reading the label…"); };
  const web = () => {
    const text = q.trim();
    if (text && !isBarcode(text)) void viaClaude((s) => findOnWeb(text, (step) => { if (!s.aborted) setSt({ kind: "claude", step }); }, s), "Searching the web…");
  };

  const busy = st.kind === "searching" || st.kind === "claude";
  const hits = st.kind === "hits" ? st.hits : st.kind === "error" ? st.hits : undefined;
  const hitsQ = st.kind === "hits" ? st.q : st.kind === "error" ? st.q ?? "" : "";

  return (
    <div className="food-lookup" data-value="">{/* (a search typed is nothing to save: src/lib/unsaved.ts) */}
      <form className="food-lookup-search" onSubmit={(e) => { e.preventDefault(); void search(); }}>
        <input className="text-input" dir="auto" type="search" enterKeyHint="search" value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Name or barcode" aria-label="Product name or barcode" data-autofocus />
        <button type="submit" className="btn sm" disabled={!q.trim() || busy}><IconSearch /> Look up</button>
      </form>

      {st.kind === "searching" && <p className="muted small" role="status">Looking it up…</p>}
      {st.kind === "claude" && (
        <div className="food-lookup-running" role="status">
          <p className="muted small" dir={textDir(st.step) ?? "auto"}><IconSpark className="spin-slow" /> {st.step}</p>
          <button type="button" className="btn ghost sm" onClick={stop}>Stop</button>
        </div>
      )}
      {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}

      {hits && (hits.length ? (
        <ul className="item-list food-lookup-hits">
          {hits.map((h) => {
            const n = h.per100;
            const has = n.kcal != null || n.protein != null;
            return (
              <li key={h.product.code}>
                <button type="button" className="nut-line" disabled={busy} onClick={() => void pick(h, hitsQ)}>
                  <span dir={textDir(h.name) ?? "auto"}><b>{h.name || h.product.code}</b>{h.brand ? <span className="muted"> · <bdi>{h.brand}</bdi></span> : null}</span>
                  <span className="muted small">{has ? `${fmtAmount(n.kcal, "kcal")}, ${fmtAmount(n.protein, "g")} protein per 100 g` : "No values on Open Food Facts yet"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : <p className="muted small">Open Food Facts doesn't have “<bdi>{hitsQ}</bdi>”.</p>)}

      {key ? (
        <div className="food-lookup-claude">
          <button type="button" className="btn ghost sm" disabled={busy} onClick={() => file.current?.click()}><IconCamera /> Read a label photo</button>
          <button type="button" className="btn ghost sm" disabled={busy || !q.trim() || isBarcode(q.trim())} onClick={web}><IconSpark /> Find it on the web</button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { photo(e.target.files?.[0]); e.target.value = ""; }} />
          <p className="muted small">Name searches go to Open Food Facts. The two with Claude ask {modelName(model)} from this device: the photo (made small, without its location) or the product's name goes to Anthropic.</p>
        </div>
      ) : (
        <div className="food-lookup-claude">
          <p className="muted small">Name searches go to Open Food Facts.</p>
          <button type="button" className="link-btn small" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key to read a label photo or find it on the web</button>
        </div>
      )}
    </div>
  );
}

export { money as lookupMoney };
