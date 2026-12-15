import { useState } from "react";
import { formatClock } from "../lib/format";
import { VERDICT_COLOR } from "../lib/risk";
import { useUnits } from "../lib/units";
import type { DepartureOption, DepartureOptimizer as OptimizerData } from "../types";

interface Props {
  data: OptimizerData;
  onChoose: (departureIso: string) => void;
}

/**
 * "When should I leave?" — scans the next 24h for the safest departure on the
 * recommended route and lets the driver jump to a better time with one click.
 * Each column is an hour offset; height encodes average risk, colour the verdict.
 */
export function DepartureOptimizer({ data, onChoose }: Props) {
  const units = useUnits();
  const [hover, setHover] = useState<DepartureOption | null>(null);

  const best = data.options.find((o) => o.offset_hours === data.best_offset_hours);
  const now = data.options.find((o) => o.offset_hours === 0);
  const maxRisk = Math.max(0.5, ...data.options.map((o) => o.average_risk));
  const improves = best && now && best.offset_hours !== 0 && best.average_risk < now.average_risk;

  return (
    <div className="optimizer card">
      <div className="optimizer__head">
        <h3 className="card__title">Best time to leave</h3>
        {best && (
          <span className="optimizer__verdict" style={{ color: VERDICT_COLOR[best.verdict] }}>
            {best.verdict}
          </span>
        )}
      </div>

      {best && (
        <p className="optimizer__advice">
          {improves ? (
            <>
              Leaving <b>+{best.offset_hours}h</b> ({formatClock(best.departure)}) is safer —{" "}
              {best.severe_miles === 0 ? "no severe miles" : `${best.severe_miles.toFixed(0)} severe mi`}{" "}
              vs {now!.severe_miles.toFixed(0)} now.
            </>
          ) : (
            <>Leaving now is the safest option in the next 24 hours.</>
          )}
        </p>
      )}

      <div className="optimizer__chart">
        {data.options.map((o) => {
          const isBest = o.offset_hours === data.best_offset_hours;
          const isNow = o.offset_hours === 0;
          return (
            <button
              key={o.offset_hours}
              className={`optimizer__bar${isBest ? " is-best" : ""}${isNow ? " is-now" : ""}`}
              style={{
                height: `${Math.max(8, (o.average_risk / maxRisk) * 100)}%`,
                background: VERDICT_COLOR[o.verdict],
              }}
              onMouseEnter={() => setHover(o)}
              onMouseLeave={() => setHover(null)}
              onClick={() => onChoose(o.departure)}
              aria-label={`Depart +${o.offset_hours}h: ${o.verdict}`}
              title={`+${o.offset_hours}h · ${o.verdict}`}
            />
          );
        })}
      </div>

      <div className="optimizer__foot">
        {hover ? (
          <span>
            <b>+{hover.offset_hours}h</b> · {formatClock(hover.departure)} · {hover.verdict} ·{" "}
            {units.distanceStr(hover.severe_miles)} severe, {units.distanceStr(hover.high_miles)} high
          </span>
        ) : (
          <span className="optimizer__hint">Now → +24h · click a bar to re-plan at that time</span>
        )}
      </div>
    </div>
  );
}
