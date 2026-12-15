import { formatDuration } from "../lib/format";
import { RISK_COLOR, RISK_ORDER, VERDICT_COLOR } from "../lib/risk";
import { useUnits } from "../lib/units";
import type { Plan, Route } from "../types";
import { RiskTimeline } from "./RiskTimeline";

interface Props {
  plan: Plan;
  selectedRoute: number | null;
  onSelect: (index: number) => void;
}

/** Stacked bar showing the mileage spent at each risk level. */
function RiskBar({ route }: { route: Route }) {
  const s = route.summary;
  const segments: [string, number][] = [
    ["Low", s.low_miles],
    ["Moderate", s.moderate_miles],
    ["High", s.high_miles],
    ["Severe", s.severe_miles],
    ["No Travel", s.no_travel_miles],
  ];
  const total = s.total_miles || 1;
  return (
    <div className="riskbar" role="img" aria-label="Risk breakdown by mileage">
      {segments.map(([label, miles]) =>
        miles > 0 ? (
          <span
            key={label}
            className="riskbar__seg"
            style={{
              width: `${(miles / total) * 100}%`,
              background: RISK_COLOR[label as keyof typeof RISK_COLOR],
            }}
            title={`${label}: ${miles.toFixed(0)} mi`}
          />
        ) : null,
      )}
    </div>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className={`metric${warn ? " metric--warn" : ""}`}>
      <span className="metric__value">{value}</span>
      <span className="metric__label">{label}</span>
    </div>
  );
}

export function RouteList({ plan, selectedRoute, onSelect }: Props) {
  const units = useUnits();
  return (
    <section className="routes">
      <h2 className="routes__title">
        {plan.routes.length} route{plan.routes.length === 1 ? "" : "s"} found
      </h2>
      {plan.routes.map((route) => {
        const selected = route.index === selectedRoute;
        const s = route.summary;
        return (
          <div
            key={route.index}
            className={`routecard${selected ? " routecard--selected" : ""}${
              route.is_recommended ? " routecard--recommended" : ""
            }`}
          >
            <button
              className="routecard__main"
              onClick={() => onSelect(route.index)}
              aria-pressed={selected}
            >
              <div className="routecard__head">
                <span className="routecard__label">{route.label}</span>
                <span className="routecard__badges">
                  <span className="pill" style={{ background: VERDICT_COLOR[s.verdict] }}>
                    {s.verdict}
                  </span>
                  {route.is_recommended && (
                    <span className="badge badge--recommended">★ Recommended</span>
                  )}
                </span>
              </div>

              <div className="routecard__metrics">
                <Metric label="Distance" value={units.distanceStr(s.total_miles)} />
                <Metric label="Travel time" value={formatDuration(s.travel_time_seconds)} />
                <Metric
                  label="Severe"
                  value={units.distanceStr(s.severe_miles)}
                  warn={s.severe_miles > 0}
                />
                <Metric label="High" value={units.distanceStr(s.high_miles)} warn={s.high_miles > 0} />
              </div>

              <RiskBar route={route} />

              <div className="routecard__foot">
                <span>Avg risk {s.average_risk.toFixed(2)}</span>
                <span className="routecard__worst" style={{ color: RISK_COLOR[s.worst_risk] }}>
                  Worst: {s.worst_risk}
                </span>
              </div>
            </button>

            {selected && <RiskTimeline route={route} />}

            {s.no_travel_miles > 0 && (
              <div className="routecard__notravel">
                ⚠ {units.distanceStr(s.no_travel_miles)} flagged <strong>No Travel</strong> for this
                load
              </div>
            )}
          </div>
        );
      })}

      <div className="legend">
        {RISK_ORDER.map((label) => (
          <span key={label} className="legend__item">
            <span className="legend__swatch" style={{ background: RISK_COLOR[label] }} />
            {label}
          </span>
        ))}
      </div>
    </section>
  );
}
