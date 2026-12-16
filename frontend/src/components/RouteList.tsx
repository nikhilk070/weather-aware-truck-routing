import { Route as RouteIcon, Info } from "lucide-react";
import type { Plan, Route } from "../types";
import { formatHours, RISK_COLOR, RISK_ORDER } from "../lib/risk";

interface Props {
  plan: Plan;
  selectedRoute: number | null;
  onSelect: (index: number) => void;
  /** Select a route and move to its detail panel. */
  onReview?: (index: number) => void;
  /** Go back to the trip form to change the trip. */
  onEdit?: () => void;
  query?: string;
}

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
  const breakdown = segments
    .filter(([, m]) => m > 0)
    .map(([l, m]) => `${l} ${m.toFixed(0)} mi`)
    .join(", ");
  return (
    <div className="riskbar-wrap">
      <div className="riskbar" role="img" aria-label={`Risk breakdown by mileage: ${breakdown || "no data"}`}>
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
      <span className="riskbar__caption">Miles by risk level</span>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="mini-stat">
      <span className="mini-stat__label">{label}</span>
      <strong>{value}</strong>
      <span className="mini-stat__sub">{sub}</span>
    </div>
  );
}

export function RouteList({ plan, selectedRoute, onSelect, onReview = onSelect, onEdit, query = "" }: Props) {
  const q = query.trim().toLowerCase();
  const routes = plan.routes.filter(
    (r) =>
      !q ||
      r.label.toLowerCase().includes(q) ||
      plan.origin.label.toLowerCase().includes(q) ||
      plan.destination.label.toLowerCase().includes(q),
  );

  return (
    <section className="routes" aria-label="Route options">
      {routes.length === 0 && <p className="routes__empty">No routes match “{query}”.</p>}
      {routes.map((route) => {
        const selected = route.index === selectedRoute;
        const s = route.summary;
        const eta = new Date(new Date(plan.departure).getTime() + s.travel_time_seconds * 1000).toISOString();
        return (
          <article
            key={route.index}
            className={`decision-card${route.is_recommended ? " decision-card--highlight" : ""}${selected ? " is-selected" : ""}`}
          >
            <div className="decision-card__meta">
              <span className="agent-label">
                <span aria-hidden>
                  <RouteIcon size={14} />
                </span>{" "}
                Route agent · just now
              </span>
              <span className="decision-card__due">
                {route.is_recommended ? "Safest pick" : `Worst: ${s.worst_risk}`}
              </span>
            </div>
            <h3 className="decision-card__title">
              {route.is_recommended ? `Take ${route.label}` : route.label}
              {selected && <span className="viewing-pill">Viewing</span>}
            </h3>

            <div className="mini-stats">
              <Stat
                label="ETA"
                value={new Date(eta).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                sub={formatHours(s.travel_time_seconds)}
              />
              <Stat
                label="Distance"
                value={`${s.total_miles.toFixed(0)} mi`}
                sub={`${route.checkpoints.length} checkpoints`}
              />
              <Stat
                label="Severe"
                value={`${s.severe_miles.toFixed(0)} mi`}
                sub={`avg risk ${s.average_risk.toFixed(2)}`}
              />
            </div>

            <RiskBar route={route} />

            <p className="decision-card__note">
              <span aria-hidden>
                <Info size={12} />
              </span>{" "}
              {s.no_travel_miles > 0
                ? `${s.no_travel_miles.toFixed(0)} mi flagged No Travel for this load.`
                : s.severe_miles > 0
                  ? `${s.severe_miles.toFixed(0)} severe mi, ${s.high_miles.toFixed(0)} high mi along this route.`
                  : "No severe weather on this route."}
            </p>

            <div className="decision-card__actions">
              <span className="text-links">
                <button type="button" onClick={() => onReview(route.index)}>
                  Review
                </button>
                {onEdit && (
                  <>
                    <span aria-hidden>·</span>
                    <button type="button" onClick={onEdit}>
                      Edit
                    </button>
                  </>
                )}
              </span>
              <button
                type="button"
                className={`btn btn--black btn--pill${selected ? " is-selected" : ""}`}
                onClick={() => onSelect(route.index)}
                aria-pressed={selected}
              >
                {selected ? "Selected" : "Use this route"}
              </button>
            </div>
          </article>
        );
      })}

      <div className="legend">
        <h3 className="legend__title">Risk legend</h3>
        <div className="legend__items">
          {RISK_ORDER.map((label) => (
            <span key={label} className="legend__item">
              <span className="legend__swatch" style={{ background: RISK_COLOR[label] }} />
              {label}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
