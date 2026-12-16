import { useState } from "react";
import { formatClock, RISK_COLOR, RISK_ORDER } from "../lib/risk";
import type { Checkpoint, Route } from "../types";

/**
 * Risk along the selected route, by distance. One ordinal series (risk level
 * 0..4): column height and the shared risk palette both encode severity, so
 * the chart survives colour-blindness and greyscale print. Hover or focus a
 * column for the exact checkpoint reading.
 */
export function RiskTimeline({ route }: { route: Route }) {
  const [hover, setHover] = useState<Checkpoint | null>(null);
  const cps = route.checkpoints;
  const total = Math.max(
    route.summary.total_miles,
    cps[cps.length - 1]?.cumulative_miles ?? 0,
    1,
  );
  if (cps.length === 0) return null;

  return (
    <section className="riskline" aria-label="Risk along the route">
      <h3 className="timeline__title">Risk along route</h3>
      <div className="riskline__plot" onMouseLeave={() => setHover(null)}>
        {cps.map((cp, i) => {
          const next = cps[i + 1];
          const start = (cp.cumulative_miles / total) * 100;
          const end = next ? (next.cumulative_miles / total) * 100 : 100;
          return (
            <span
              key={cp.index}
              className={`riskline__col${hover && hover.index !== cp.index ? " is-dim" : ""}`}
              style={{ left: `${start}%`, width: `${Math.max(0.8, end - start)}%` }}
              tabIndex={0}
              role="img"
              aria-label={`${cp.cumulative_miles.toFixed(0)} mi, ${cp.risk}, ${formatClock(cp.eta)}`}
              onMouseEnter={() => setHover(cp)}
              onFocus={() => setHover(cp)}
              onBlur={() => setHover(null)}
            >
              <i
                style={{
                  height: `${((cp.risk_level + 0.6) / 4.6) * 100}%`,
                  background: RISK_COLOR[cp.risk],
                }}
              />
            </span>
          );
        })}
      </div>
      <div className="riskline__axis" aria-hidden>
        <span>Origin</span>
        <span className="riskline__scale">
          {RISK_ORDER.map((r) => (
            <span key={r} title={r} style={{ background: RISK_COLOR[r] }} />
          ))}
        </span>
        <span>Destination</span>
      </div>
      <p className="timeline__foot riskline__readout">
        {hover ? (
          <>
            <b>{hover.risk}</b> · {hover.cumulative_miles.toFixed(0)} mi ·{" "}
            {formatClock(hover.eta)} ·{" "}
            {hover.weather.available
              ? `${hover.weather.wind_mph.toFixed(0)} mph wind · ${hover.weather.rain_in_per_hr.toFixed(2)} in/hr rain · ${hover.weather.snow_in_per_hr.toFixed(2)} in/hr snow`
              : "forecast unavailable"}
          </>
        ) : (
          "Hover a column for the checkpoint forecast."
        )}
      </p>
    </section>
  );
}
