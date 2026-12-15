import { useState } from "react";
import { formatClock } from "../lib/format";
import { RISK_COLOR, RISK_ORDER } from "../lib/risk";
import { useUnits } from "../lib/units";
import type { Checkpoint, Route } from "../types";

/**
 * Risk-vs-distance timeline for one route: where along the trip the risk rises.
 *
 * One ordinal series (risk level 0..4) over distance. Column height AND the
 * app's ordered risk palette both encode severity (redundant encoding, so it
 * survives colour-blindness and greyscale print). A hover layer gives the exact
 * checkpoint, matching the dataviz interaction rule for bar charts.
 */
export function RiskTimeline({ route }: { route: Route }) {
  const units = useUnits();
  const [hover, setHover] = useState<Checkpoint | null>(null);

  const W = 100;
  const H = 34;
  const total = route.summary.total_miles || 1;
  const cps = route.checkpoints;

  return (
    <div className="timeline">
      <div className="timeline__plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img"
             aria-label="Risk along the route by distance">
          {/* Baseline */}
          <line x1={0} y1={H - 0.5} x2={W} y2={H - 0.5} stroke="var(--border)" strokeWidth={0.5} />
          {cps.map((cp, i) => {
            const next = cps[i + 1];
            const x = (cp.cumulative_miles / total) * W;
            const xEnd = next ? (next.cumulative_miles / total) * W : W;
            const w = Math.max(0.6, xEnd - x);
            // Height grows with risk; +0.4 so even Low is visible.
            const h = ((cp.risk_level + 0.6) / 4.6) * (H - 2);
            return (
              <rect
                key={cp.index}
                x={x}
                y={H - h - 0.5}
                width={w}
                height={h}
                fill={RISK_COLOR[cp.risk]}
                opacity={hover && hover.index !== cp.index ? 0.45 : 1}
                onMouseEnter={() => setHover(cp)}
                onMouseLeave={() => setHover(null)}
              />
            );
          })}
        </svg>
        {hover && (
          <div className="timeline__tip">
            <b style={{ color: RISK_COLOR[hover.risk] }}>{hover.risk}</b>
            {" · "}
            {units.distanceStr(hover.cumulative_miles)} · {formatClock(hover.eta)}
            <br />
            {units.speedStr(hover.weather.wind_mph)} wind ·{" "}
            {hover.weather.rain_in_per_hr.toFixed(2)} in/hr rain
          </div>
        )}
      </div>
      <div className="timeline__axis">
        <span>Origin</span>
        <span className="timeline__scale">
          {RISK_ORDER.map((r) => (
            <span key={r} className="timeline__swatch" style={{ background: RISK_COLOR[r] }} />
          ))}
        </span>
        <span>Destination</span>
      </div>
    </div>
  );
}
