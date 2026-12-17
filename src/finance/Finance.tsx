/* Finance (Finance Path, moved in: PLAN.md §13): #finance (Overview), #finance/cashflow, #finance/investments[/<source id>
   | /loan/<id>], #finance/projection[/<source id>], #finance/settings. Loaded on first use (lazyPart). Nothing shows
   until the PIN opens it (src/finance/state/lock.ts); its data syncs as its own encrypted file, never in the vault. */
import "./finance.css";
import "./state/boot";
import { PinPad, PinSetup } from "./components/PinPad";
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

export default function Finance({ sub }: { sub?: string }) {
  const lk = useLock();
  const { view, rest } = finRoute(sub);
  if (lk === "none") return <div className="fin"><PinSetup /></div>;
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
