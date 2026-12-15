import type { Plan, Route } from "../types";
import { formatHours, RISK_COLOR, RISK_ORDER } from "../lib/risk";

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
  return (
    <section className="routes">
      <h2 className="routes__title">
        {plan.routes.length} route{plan.routes.length === 1 ? "" : "s"} found
      </h2>
      {plan.routes.map((route) => {
        const selected = route.index === selectedRoute;
        const s = route.summary;
        return (
          <button
            key={route.index}
            className={`routecard${selected ? " routecard--selected" : ""}${
              route.is_recommended ? " routecard--recommended" : ""
            }`}
            onClick={() => onSelect(route.index)}
            aria-pressed={selected}
          >
            <div className="routecard__head">
              <span className="routecard__label">{route.label}</span>
              {route.is_recommended && (
                <span className="badge badge--recommended">★ Recommended</span>
              )}
            </div>

            <div className="routecard__metrics">
              <Metric label="Distance" value={`${s.total_miles.toFixed(0)} mi`} />
              <Metric label="Travel time" value={formatHours(s.travel_time_seconds)} />
              <Metric
                label="Severe mi"
                value={s.severe_miles.toFixed(0)}
                warn={s.severe_miles > 0}
              />
              <Metric
                label="High mi"
                value={s.high_miles.toFixed(0)}
                warn={s.high_miles > 0}
              />
            </div>

            <RiskBar route={route} />

            <div className="routecard__foot">
              <span>Avg risk {s.average_risk.toFixed(2)}</span>
              <span className="routecard__worst" style={{ color: RISK_COLOR[s.worst_risk] }}>
                Worst: {s.worst_risk}
              </span>
            </div>
            {s.no_travel_miles > 0 && (
              <div className="routecard__notravel">
                ⚠ {s.no_travel_miles.toFixed(0)} mi flagged <strong>No Travel</strong> for this
                load
              </div>
            )}
          </button>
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
