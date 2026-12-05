/* Home's Finance card (`finance` in HOME_CARDS; its heading and fold are Home's): net worth, what's left over this
   month and what's still to pay, as •••• until tapped (PLAN.md §13). A tap shows them, asking for the PIN first when
   Finance is locked; they're hidden again on leaving Home and when Finance locks. Loaded with Finance's code. */
import { useEffect, useMemo, useState } from "react";
import "./finance.css";
import "./state/boot";
import { PinPad } from "./components/PinPad";
import { IconEye, IconEyeOff } from "./components/Icons";
import { netWorth, monthSum, upcoming } from "./lib/finance";
import { fmt } from "./lib/money";
import { thisMonth } from "./lib/dates";
import { useLock } from "./state/lock";
import { useLive } from "./state/market";
import { useAppState } from "./state/store";
import { finHref } from "./nav";

const HIDDEN = "••••••";

function Amounts({ shown }: { shown: boolean }) {
  const s = useAppState();
  const D = s.settings.display;
  const live = useLive(s);
  const v = useMemo(() => {
    if (!shown) return null;
    const nw = netWorth(s, undefined, live);
    const m = monthSum(s, thisMonth());
    const up = upcoming(s);
    return { nw: nw.total, net: m.net, income: m.income, out: m.expense + m.invest, rest: up.restOfMonth };
  }, [s, shown, live]);
  return (
    <dl className="fin-home">
      <div>
        <dt><a href={finHref("")}>Net worth</a></dt>
        <dd>{v ? fmt(v.nw, D) : HIDDEN}</dd>
      </div>
      <div>
        <dt><a href={finHref("cashflow")}>Left over this month</a></dt>
        <dd className={v ? (v.net >= 0 ? "pos" : "neg") : undefined}>{v ? fmt(v.net, D, { sign: true }) : HIDDEN}</dd>
        {v && <span className="muted small">{fmt(v.income, D)} in · {fmt(v.out, D)} out</span>}
      </div>
      <div>
        <dt><a href={finHref("")}>Still to pay this month</a></dt>
        <dd>{v ? fmt(v.rest, D) : HIDDEN}</dd>
      </div>
    </dl>
  );
}

export default function FinanceHomeCard() {
  const lk = useLock();
  const [shown, setShown] = useState(false);
  const [asking, setAsking] = useState(false);
  useEffect(() => { if (lk !== "open") setShown(false); else if (asking) { setAsking(false); setShown(true); } }, [lk]); // eslint-disable-line react-hooks/exhaustive-deps

  if (lk === "none") {
    return (
      <div className="fin">
        <p className="muted small">Balances, cash flow, loans and projections, encrypted with a PIN. <a href={finHref("")}>Set up Finance</a></p>
      </div>
    );
  }
  return (
    <div className="fin">
      <Amounts shown={shown && lk === "open"} />
      {asking && lk === "locked" ? (
        <div className="fin-home-pin">
          <PinPad compact />
          <button type="button" className="text-btn muted small" onClick={() => setAsking(false)}>Cancel</button>
        </div>
      ) : (
        <button type="button" className="btn ghost sm" aria-pressed={shown}
          onClick={() => { if (shown) setShown(false); else if (lk === "open") setShown(true); else setAsking(true); }}>
          {shown ? <><IconEyeOff width={18} height={18} /> Hide amounts</> : <><IconEye width={18} height={18} /> Show amounts</>}
        </button>
      )}
    </div>
  );
}
