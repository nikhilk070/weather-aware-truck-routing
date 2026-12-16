import { useState } from "react";
import { formatClock, VERDICT_COLOR } from "../lib/risk";
import type { DepartureOption, DepartureOptimizer as OptimizerData } from "../types";

interface Props {
  data: OptimizerData;
  onChoose: (departureIso: string) => void;
  disabled?: boolean;
}

/**
 * "Best time to leave": the API scores the recommended route at each departure
 * offset in the next 24 h. One column per offset; height encodes average risk
 * and colour the go/no-go verdict (labelled in the readout, never colour
 * alone). Selecting a column re-plans the trip at that departure.
 */
export function DepartureOptimizer({ data, onChoose, disabled = false }: Props) {
  const [hover, setHover] = useState<DepartureOption | null>(null);

  const best = data.options.find((o) => o.offset_hours === data.best_offset_hours);
  const now = data.options.find((o) => o.offset_hours === 0);
  const maxRisk = Math.max(0.5, ...data.options.map((o) => o.average_risk));
  const last = data.options[data.options.length - 1]?.offset_hours ?? 24;
  const improves =
    !!best && !!now && best.offset_hours !== 0 && best.average_risk < now.average_risk;
  const shown = hover ?? best;

  return (
    <section className="optimizer" aria-label="Best time to leave">
      <h3 className="timeline__title">Best time to leave</h3>
      {best && now && (
        <p className="optimizer__advice">
          {improves ? (
            <>
              Leaving <b>+{best.offset_hours}h</b> ({formatClock(best.departure)}) is safer:{" "}
              {best.severe_miles === 0
                ? "no severe miles"
                : `${best.severe_miles.toFixed(0)} severe mi`}{" "}
              versus {now.severe_miles.toFixed(0)} now.
            </>
          ) : (
            <>Leaving at the planned time is the safest option in the next {last} hours.</>
          )}
        </p>
      )}

      <div className="optimizer__chart" onMouseLeave={() => setHover(null)}>
        {data.options.map((o) => {
          const isBest = o.offset_hours === data.best_offset_hours;
          return (
            <button
              key={o.offset_hours}
              type="button"
              className={`optimizer__bar${isBest ? " is-best" : ""}${
                o.offset_hours === 0 ? " is-now" : ""
              }`}
              disabled={disabled}
              onMouseEnter={() => setHover(o)}
              onFocus={() => setHover(o)}
              onBlur={() => setHover(null)}
              onClick={() => onChoose(o.departure)}
              aria-label={`Depart +${o.offset_hours}h, ${formatClock(o.departure)}: ${o.verdict}, average risk ${o.average_risk.toFixed(2)}. Re-plan at this time.`}
            >
              <i
                style={{
                  height: `${Math.max(10, (o.average_risk / maxRisk) * 100)}%`,
                  background: VERDICT_COLOR[o.verdict],
                }}
              />
            </button>
          );
        })}
      </div>
      <div className="optimizer__axis" aria-hidden>
        <span>Now</span>
        <span>+{Math.round(last / 2)}h</span>
        <span>+{last}h</span>
      </div>

      {shown && (
        <p className="optimizer__readout">
          <b>{shown === best && !hover ? "Best · " : ""}+{shown.offset_hours}h</b>{" "}
          {formatClock(shown.departure)} · {shown.verdict} · {shown.severe_miles.toFixed(0)} severe
          mi · {shown.high_miles.toFixed(0)} high mi
        </p>
      )}
      <p className="timeline__foot">Select an hour to re-plan the trip at that departure.</p>
    </section>
  );
}
