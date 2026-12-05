/* A source's own projection on its page: 10 years with and without its contributions. */
import { TimeChart, monthTicks } from "./TimeChart";
import { FinCard } from "./FinCards";
import { addMonths, monthLabel } from "../lib/dates";
import { valueNow } from "../lib/finance";
import type { LiveMap } from "../lib/market";
import { vestLumps } from "../lib/projection";
import { project } from "../lib/compound";
import { fmt } from "../lib/money";
import type { AppState } from "../state/store";
import type { Source } from "../types";
import { thisMonth } from "../lib/dates";
import { WITHOUT_COLOR, WITH_COLOR } from "../views/Projection";

const YEARS = 10;

export function SourceProjection({ s, source, live }: { s: AppState; source: Source; live?: LiveMap }) {
  const b0 = valueNow(s, source.id, live) ?? 0;
  const months = YEARS * 12;
  const lumps = vestLumps(live?.get(source.id), months);
  if (!b0 && !source.monthly && !lumps) return null;
  const w = project(source, b0, { months, contributions: true, lumps });
  const wo = project(source, b0, { months, contributions: false });
  const C = source.currency;
  const now = thisMonth();
  const hasContrib = source.monthly > 0 || !!lumps;
  const vests = !!lumps && !(source.monthly > 0); // RSUs: what comes in is the vests
  const withLabel = vests ? "With future vests" : "With contributions";
  const withoutLabel = vests ? "Vested only" : "Without contributions";
  return (
    <FinCard page="source" id="projection" title={`In ${YEARS} years`} count={fmt(w.balance[months], C, { compact: true })}
      link={<a className="btn ghost sm" href={`#finance/projection/${source.id}`}>More</a>}>
      <div className="tiles">
        {hasContrib && (
          <div className="tile">
            <span className="tile-label"><i className="key-line" style={{ background: WITH_COLOR }} />{withLabel}</span>
            <b className="tile-value">{fmt(w.balance[months], C)}</b>
            <span className="muted small">{vests ? `${fmt(w.contributed[months], C, { compact: true })} vesting at today's price` : `You put in ${fmt(w.contributed[months], C, { compact: true })}`}</span>
          </div>
        )}
        <div className="tile">
          <span className="tile-label"><i className={`key-line${hasContrib ? " dashed" : ""}`} style={{ background: WITHOUT_COLOR, color: WITHOUT_COLOR }} />{hasContrib ? withoutLabel : "Balance"}</span>
          <b className="tile-value">{fmt(wo.balance[months], C)}</b>
          <span className="muted small">Fees {fmt(wo.fees[months], C, { compact: true })}</span>
        </div>
      </div>
      <TimeChart
        n={months + 1} title={`${source.name} projected over ${YEARS} years`}
        xLabel={(i) => monthLabel(addMonths(now, i))} xTick={(i) => addMonths(now, i).slice(0, 4)} xTicks={monthTicks(now, months + 1)}
        series={[
          ...(hasContrib ? [{ id: "with", label: withLabel, color: WITH_COLOR, values: w.balance }] : []),
          { id: "without", label: hasContrib ? withoutLabel : "Balance", color: WITHOUT_COLOR, values: wo.balance, dashed: hasContrib },
        ]}
        format={(v) => fmt(v, C)} tick={(v) => fmt(v, C, { compact: true })} height={190} legend={false}
      />
    </FinCard>
  );
}
