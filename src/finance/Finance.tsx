/* Finance (Finance Path, moved in: PLAN.md §13): #finance (Overview), #finance/cashflow, #finance/investments[/<source id>
   | /loan/<id>], #finance/projection[/<source id>], #finance/settings. Loaded on first use (lazyPart). Nothing shows
   until the PIN opens it (src/finance/state/lock.ts); the data is its own encrypted gist, never the vault. */
import "./finance.css";
import "./state/boot";
import { useState } from "react";
import { PinPad, PinSetup } from "./components/PinPad";
import { financePathState, financePathSync, hasFinancePath } from "./state/finpath";
import { IconLock } from "./components/Icons";
import { SyncPill } from "./components/SyncPill";
import { lock, useLock } from "./state/lock";
import { CashFlow } from "./views/CashFlow";
import { Investments } from "./views/Investments";
import { Overview } from "./views/Overview";
import { Projection } from "./views/Projection";
import { FinSettings } from "./views/Settings";
import { FIN_SECTIONS, FinSettingsIcon, finHref, finRoute, type FinView } from "./nav";

/** Finance's links (the iPhone; from 768 px the sidebar has them), its sync pill and Lock. */
function FinBar({ view, sub }: { view: FinView; sub: boolean }) {
  return (
    <div className="fin-bar">
      {!sub && (
        <nav className="fin-nav" aria-label="Finance">
          {FIN_SECTIONS.map(({ id, label, Icon }) => (
            <a key={id} href={finHref(id)} aria-current={view === id ? "page" : undefined}><Icon /><span>{label}</span></a>
          ))}
          <a href={finHref("settings")} aria-current={view === "settings" ? "page" : undefined} aria-label="Finance settings"><FinSettingsIcon /></a>
        </nav>
      )}
      <div className="fin-status">
        <SyncPill />
        <button type="button" className="btn ghost sm" onClick={() => lock()}><IconLock /> Lock</button>
      </div>
    </div>
  );
}

/** Set up with a PIN; in a browser where Finance Path has data, offer to start from it (it syncs anyway, this is faster). */
function Setup() {
  const [bring, setBring] = useState(hasFinancePath);
  const fp = hasFinancePath();
  return (
    <PinSetup from={() => (fp && bring ? { state: financePathState(), sync: financePathSync() } : null)}>
      {fp && (
        <label className="pin-check">
          <input type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} />
          <span className="small"><b>Start from Finance Path's data in this browser</b><br />
            <span className="muted">{financePathSync()?.key ? "Its data and its sync come over (no passphrase needed). Finance Path itself is left as it is." : "Its data comes over; connect the gist in Finance settings. Finance Path itself is left as it is."}</span></span>
        </label>
      )}
    </PinSetup>
  );
}

export default function Finance({ sub }: { sub?: string }) {
  const lk = useLock();
  const { view, rest } = finRoute(sub);
  if (lk === "none") return <div className="fin"><Setup /></div>;
  if (lk === "locked") return <div className="fin"><PinPad /></div>;
  return (
    <div className="fin">
      <FinBar view={view} sub={!!rest} />
      {view === "cashflow" ? <CashFlow />
        : view === "investments" ? <Investments sub={rest} />
        : view === "projection" ? <Projection sub={rest} />
        : view === "settings" ? <FinSettings />
        : <Overview />}
    </div>
  );
}
