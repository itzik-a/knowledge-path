/* Bars on one axis of years (shared/people.ts `axisOf`: long empty stretches squeezed to a ≈ break), oldest first:
   lives on #people → Timeline, and a topic's Timeline tab (people's lives, the periods of saved links and notes,
   subtopics' eras as bands). */
import type { ReactNode } from "react";
import { axisOf, yearText } from "../../shared/people.ts";

export interface Span {
  key: string;
  title: string;
  /** after the title: "1861–1925", "27 BC–476" */
  sub?: string;
  start: number;
  end: number;
  href?: string;
  /** a tap that isn't a link (opens a sheet) */
  onOpen?: () => void;
  /** the bar's look: `open` (fades out: living), `guess` (fades in: unknown start), `k-<kind>` (its colour), `era` (a band) */
  cls?: string;
  /** before the title (an avatar, an icon) */
  lead?: ReactNode;
}

export function TimelineBars({ spans, label }: { spans: Span[]; label?: string }) {
  const { pos, ticks, breaks } = axisOf(spans);
  const pct = (y: number) => `${pos(y)}%`;
  return (
    <div className="lives" aria-label={label}>
      <div className="lives-axis" aria-hidden="true">
        {ticks.map((t) => <span key={t.year} className={t.at < 6 ? "start" : t.at > 94 ? "end" : undefined} style={{ left: `${t.at}%` }}>{t.year === 0 ? "AD 1" : yearText(t.year)}</span>)}
        {breaks.map((b) => <b key={b} className="axis-break" style={{ left: `${b}%` }}>≈</b>)}
      </div>
      <ul className="lives-list">
        {spans.map((s) => {
          const inner = (
            <>
              <span className="life-grid" aria-hidden="true">{ticks.map((t) => <i key={t.year} style={{ left: `${t.at}%` }} />)}{breaks.map((b) => <i key={"b" + b} className="gap" style={{ left: `${b}%` }} />)}</span>
              <span className={`life-bar${s.cls ? " " + s.cls : ""}`} style={{ left: pct(s.start), width: `calc(${pct(s.end)} - ${pct(s.start)})` }} />
              <span className="life-label" style={{ ["--at" as string]: pct(s.start) }}>
                {s.lead}
                <span className="life-name" dir="auto">{s.title}</span>
                {s.sub && <span className="muted small">{s.sub}</span>}
              </span>
            </>
          );
          const tip = s.sub ? `${s.title}: ${s.sub}` : s.title;
          return (
            <li key={s.key} className={s.cls?.includes("era") ? "era-row" : undefined}>
              {s.href
                ? <a href={s.href} className="life" title={tip}>{inner}</a>
                : <button type="button" className="life" title={tip} onClick={s.onOpen}>{inner}</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
