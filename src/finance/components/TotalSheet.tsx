/* Which investments count in the totals (net worth on Overview and Home, the net-worth chart, the combined
   projection). One left out keeps its page and can still be picked on Projection. */
import { countedSources, sourceColor, toDisplay, valueNow } from "../lib/finance";
import { fmt } from "../lib/money";
import { liveSources, setCounted } from "../state/actions";
import { useLive } from "../state/market";
import { useAppState } from "../state/store";
import { Sheet, Switch } from "./ui";

export function TotalSheet({ onClose }: { onClose: () => void }) {
  const s = useAppState();
  const live = useLive(s);
  const sources = liveSources(s);
  const D = s.settings.display;
  const inD = (id: string, c: (typeof sources)[number]["currency"]) => { const v = valueNow(s, id, live); return v == null ? null : toDisplay(s, v, c); };
  const counted = countedSources(s);
  const total = counted.reduce((a, x) => a + (inD(x.id, x.currency) ?? 0), 0);
  return (
    <Sheet title="Count in the total" onClose={onClose}>
      <p className="muted small">Net worth, its chart and the combined projection add up the investments switched on here. One that's off still has its page and can be picked on Projection.</p>
      <ul className="total-list">
        {sources.map((x) => {
          const v = inD(x.id, x.currency);
          return (
            <li key={x.id}>
              <label className="total-row">
                <span className="swatch" style={{ background: sourceColor(x) }} aria-hidden="true" />
                <span className="total-name">
                  <span dir="auto">{x.name}</span>
                  <span className="muted small">{v != null ? fmt(v, D) : "No balance"}</span>
                </span>
                <Switch on={!x.excluded} onChange={(on) => setCounted(x.id, on)} label={`Count ${x.name} in the total`} />
              </label>
            </li>
          );
        })}
      </ul>
      <p className="total-sum"><span>{counted.length} of {sources.length} counted</span><b>{fmt(total, D)}</b></p>
    </Sheet>
  );
}
