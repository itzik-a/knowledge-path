/* "How do I get there?" with Claude (PLAN.md §34, milestone 136): one leg (`from`, the stop it starts at) or a whole
   day's. Nothing is asked until Ask Claude is tapped (from this device, with its own key; src/state/tripLegs.ts);
   the answer is shown to check and change, and only Save writes the legs (one write, Undo). */
import { useEffect, useRef, useState } from "react";
import { dayDate, hasGeo, parseTrip, shortDay, type Place } from "../../shared/trips.ts";
import type { AnsweredLeg } from "../../shared/trip-legs.ts";
import { modelName, useClaudeKey, useModelFor } from "../lib/claude";
import { openSheet } from "../lib/sheets";
import { showToast } from "../lib/toast";
import { usd } from "../lib/format";
import { useIndex } from "../state/store";
import { setTripLegs } from "../state/trips";
import { askLegs } from "../state/tripLegs";
import { Sheet, closeSheet } from "./ui";

type State =
  | { kind: "idle" }
  | { kind: "running"; step?: string }
  | { kind: "done"; legs: (AnsweredLeg & { on: boolean })[]; stops: Place[]; usd: number; model: string }
  | { kind: "error"; message: string };


export function LegsSheet({ path, day: n, from, onClose }: { path: string; day: number; from?: number; onClose: () => void }) {
  const ix = useIndex();
  const d = ix.docs.get(path);
  const key = useClaudeKey();
  const model = useModelFor("trips");
  const box = useRef<HTMLDivElement>(null);
  const [st, setSt] = useState<State>({ kind: "idle" });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const trip = parseTrip(d?.body ?? "");
  const day = trip.days.find((x) => x.n === n);
  const stops = day?.places ?? [];
  const date = dayDate(d?.trip?.start, n);
  // one leg, or the day's legs still to plan (all of them when every leg has one)
  const todo = from != null ? (from < stops.length - 1 ? [from] : [])
    : (() => { const all = stops.slice(0, -1).map((_, i) => i); const open = all.filter((i) => !stops[i].leg); return open.length ? open : all; })();
  const title = from != null ? "How do I get there?" : `Getting about on day ${n}`;
  const close = () => { abort.current?.abort(); onClose(); };

  if (!d || !day || !todo.length) {
    return <Sheet title={title} onClose={close}><p className="muted small">{!d || !day ? "This day isn't in the trip any more." : "A day needs two stops for a leg between them."}</p></Sheet>;
  }

  const ask = async () => {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setSt({ kind: "running" });
    try {
      const r = await askLegs({
        where: [...(d.trip?.cities ?? []), ...(d.trip?.countries ?? [])], date,
        stops: stops.map((p) => ({ name: p.name, ...(hasGeo(p) ? { lat: p.lat, lng: p.lng } : {}), time: p.time })),
        only: todo,
      }, (step) => { if (!ac.signal.aborted) setSt({ kind: "running", step }); }, ac.signal);
      if (ac.signal.aborted) return;
      const legs = r.legs.filter((l) => todo.includes(l.from)).map((l) => ({ ...l, on: !stops[l.from].leg || from != null }));
      setSt(legs.length ? { kind: "done", legs, stops, usd: r.usd, model: r.model } : { kind: "error", message: "Claude's answer didn't cover these legs; try again" });
    } catch (e) {
      if (!ac.signal.aborted) setSt({ kind: "error", message: (e as Error).message });
    }
  };
  const stop = () => { abort.current?.abort(); setSt({ kind: "idle" }); };
  const pair = (i: number, of = stops) => <><span dir="auto">{of[i].name}</span> → <span dir="auto">{of[i + 1].name}</span></>;

  if (!key) {
    return (
      <Sheet title={title} onClose={close}>
        <div ref={box} className="form-grid">
          <p className="muted small">Claude looks up the way from stop to stop from this device, with its own Claude key: the stops' names and places go straight to Anthropic, and Claude searches the web for lines and fares.</p>
          <button type="button" className="btn primary" onClick={() => openSheet({ kind: "claudeKey" })}>Add a Claude key for this device</button>
        </div>
      </Sheet>
    );
  }

  if (st.kind === "done") {
    // the stops it was asked about: the day may have changed since (another device), so each leg goes to its own stop, if
    // the next one is still the same
    const asked = st.stops;
    const stopNow = (i: number) => stops.find((p, k) => p.key === asked[i].key && stops[k + 1]?.key === asked[i + 1].key);
    const chosen = st.legs.filter((l) => l.on);
    const set = (i: number, patch: Partial<AnsweredLeg & { on: boolean }>) => setSt({ ...st, legs: st.legs.map((l, k) => (k === i ? { ...l, ...patch } : l)) });
    const save = () => {
      const legs = chosen.filter((l) => l.text.trim()).flatMap((l) => { const p = stopNow(l.from); return p ? [{ p, text: l.text.trim() }] : []; });
      if (legs.length) setTripLegs(path, legs);
      else if (chosen.length) { showToast("These stops aren't in this order any more: ask again"); return; }
      closeSheet(box.current);
    };
    return (
      <Sheet title={title} onClose={close}>
        <div ref={box} className="form-grid" data-unsaved="save" data-dirty={chosen.length > 0}>
          <ul className="legs-answer">
            {st.legs.map((l, i) => (
              <li key={l.from}>
                <label className="legs-pick">
                  <input type="checkbox" checked={l.on} onChange={(e) => set(i, { on: e.target.checked })} />
                  <span className="small">{pair(l.from, asked)}</span>
                </label>
                <input className="text-input" dir="auto" aria-label={`The way from ${asked[l.from].name}`} value={l.text} onChange={(e) => set(i, { text: e.target.value, on: true })} />
                {l.tip && <p className="muted small" dir="auto">{l.tip}</p>}
                {stopNow(l.from)?.leg && <p className="muted small" dir="auto">Now: {stopNow(l.from)!.leg!.text}</p>}
              </li>
            ))}
          </ul>
          <p className="muted small">By Claude {modelName(st.model).replace(/^Claude /, "")} from the web, {usd(st.usd)}: check times and fares before you go.</p>
          <div className="btn-row">
            <button type="button" className="btn primary" data-save disabled={!chosen.length} onClick={save}>{chosen.length === 1 ? "Save the leg" : `Save ${chosen.length} legs`}</button>
            <button type="button" className="btn" onClick={ask}>Ask again</button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title={title} onClose={close}>
      <div ref={box} className="form-grid">
        <p className="muted small">Day {n}{date ? ` · ${shortDay(date)}` : ""}{todo.length > 1 ? ` · ${todo.length} legs` : ""}</p>
        <ul className="legs-ask">{todo.map((i) => <li key={i} className="small">{pair(i)}{stops[i].leg && <span className="muted" dir="auto"> · now {stops[i].leg!.text}</span>}</li>)}</ul>
        {st.kind === "running"
          ? <>
              <p className="muted small" role="status">{st.step ?? "Asking Claude…"}</p>
              <button type="button" className="btn" onClick={stop}>Stop</button>
            </>
          : <>
              {st.kind === "error" && <p className="form-error" role="alert">{st.message}</p>}
              <p className="muted small">{modelName(model)} searches the web from this device for the lines, times and fares (about $0.05–0.20). You check the answer before anything is saved.</p>
              <button type="button" className="btn primary" onClick={ask}>{st.kind === "error" ? "Try again" : "Ask Claude"}</button>
            </>}
      </div>
    </Sheet>
  );
}
