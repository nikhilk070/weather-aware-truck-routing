import { Ban, Brain, CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import type { Plan, Route, VerdictLabel } from "../types";
import {
  formatClock,
  formatHours,
  RISK_COLOR,
  VERDICT_COLOR,
  VERDICT_MESSAGE,
} from "../lib/risk";
import { DepartureOptimizer } from "./DepartureOptimizer";
import { shortPlace } from "../lib/place";
import { RiskTimeline } from "./RiskTimeline";

interface Props {
  plan: Plan | null;
  route: Route | null;
  demo: boolean;
  loading?: boolean;
  /** Re-plan the same trip at another departure (from the optimizer). */
  onReplanAt?: (departureIso: string) => void;
  /** Fit the map to this route and bring the map into view. */
  onViewOnMap?: () => void;
}

const VERDICT_ICON: Record<VerdictLabel, typeof Ban> = {
  Clear: CircleCheck,
  Caution: TriangleAlert,
  Avoid: OctagonAlert,
  "Do Not Travel": Ban,
};

/** Go/no-go call for the selected route, as returned by the planning API. */
function Verdict({ route }: { route: Route }) {
  const v = route.summary.verdict;
  const Icon = VERDICT_ICON[v];
  return (
    <div className="verdict-row" role="status">
      <span className="verdict-row__icon" style={{ color: VERDICT_COLOR[v] }} aria-hidden>
        <Icon size={17} />
      </span>
      <div className="verdict-row__body">
        <span className="verdict-row__label">Go / no-go</span>
        <strong>{v}</strong>
        <span className="verdict-row__msg">{VERDICT_MESSAGE[v]}</span>
      </div>
    </div>
  );
}

import reefer from "../assets/reefer.webp";
function TruckArt() {
  return (
    <img
      className="detail__truck"
      src={reefer}
      alt="White sleeper tractor with refrigerated trailer"
    />
  );
}

function whyRecommended(plan: Plan, route: Route): string {
  const s = route.summary;
  const others = plan.routes.filter((r) => r.index !== route.index);
  if (!route.is_recommended) {
    const rec = plan.routes.find((r) => r.is_recommended);
    return rec
      ? `Route agent picked ${rec.label} instead: ${rec.summary.severe_miles.toFixed(0)} severe mi and avg risk ${rec.summary.average_risk.toFixed(2)}, versus ${s.severe_miles.toFixed(0)} severe mi and ${s.average_risk.toFixed(2)} here.`
      : "Review the risk breakdown before approving this route.";
  }
  const worstOther = Math.max(0, ...others.map(r=>r.summary.severe_miles+r.summary.no_travel_miles));
  const exposed=s.severe_miles+s.no_travel_miles;
  return `For this ${plan.load_lb.toLocaleString()} lb load, ${exposed.toFixed(0)} mi fall in Severe or No Travel conditions${worstOther>exposed ? `, compared with up to ${worstOther.toFixed(0)} mi on other routes` : ""}. Average risk is ${s.average_risk.toFixed(2)} out of 4. Check conditions before departure.`;
}

export function RouteDetail({ plan, route, demo, loading = false, onReplanAt, onViewOnMap }: Props) {
  if (!plan || !route) {
    return (
      <aside className="detail detail--empty" aria-label="Route detail">
        <div className="detail__head">
          <div>
            <h2 className="detail__id">No route yet</h2>
            <p className="detail__sub">
              Plan a trip to see the agent&rsquo;s pick
            </p>
          </div>
          <span className="pill pill--orange">Waiting</span>
        </div>
        <TruckArt />
        <div className="agent-note">
          <span className="agent-note__icon" aria-hidden>
            <Brain size={15}/>
          </span>
          <p>
            The route agent samples weather at checkpoints along every route,
            timed to the truck&rsquo;s arrival, then proposes the safest option.
            You approve once.
          </p>
        </div>
        <ol className="detail__steps">
          <li>
            <span>1</span>Enter origin, destination, departure and load.
          </li>
          <li>
            <span>2</span>Compare route decision cards on the left.
          </li>
          <li>
            <span>3</span>Approve the recommended route here.
          </li>
        </ol>
      </aside>
    );
  }

  const s = route.summary;
  const eta = new Date(
    new Date(plan.departure).getTime() + s.travel_time_seconds * 1000,
  ).toISOString();
  const worstCheckpoints = [...route.checkpoints]
    .sort(
      (a, b) =>
        b.risk_level - a.risk_level || a.cumulative_miles - b.cumulative_miles,
    )
    .slice(0, 4)
    .sort((a, b) => a.cumulative_miles - b.cumulative_miles);
  const progress = Math.min(100, Math.max(6, (1 - s.average_risk / 4) * 100));

  return (
    <aside className="detail" aria-label="Selected route detail" tabIndex={-1}>
      <div className="detail__head">
        <div>
          <h2 className="detail__id">{route.label}</h2>
          <p
            className="detail__sub"
            title={`${plan.origin.label} to ${plan.destination.label}`}
          >
            {shortPlace(plan.origin.label)} to {shortPlace(plan.destination.label)}
          </p>
        </div>
        <span className={`pill${route.is_recommended ? " pill--orange" : ""}`}>
          {route.is_recommended ? "Recommended" : `Worst: ${s.worst_risk}`}
        </span>
      </div>

      <TruckArt />

      <div className="detail__load">
        <div className="detail__load-row">
          <strong>{plan.load_lb.toLocaleString()} lb load</strong>
          <span>Sampled every {plan.sample_interval_miles} mi</span>
        </div>
        <div className="detail__load-row detail__load-row--places">
          <span title={plan.origin.label}>{shortPlace(plan.origin.label)}</span>
          <span title={plan.destination.label}>{shortPlace(plan.destination.label)}</span>
        </div>
        <div className="progress" role="img" aria-label="Route safety score">
          <span style={{ width: `${progress}%` }} />
        </div>
        <div className="detail__eta">
          <strong>ETA {formatClock(eta)}</strong>
          <span>
            {s.total_miles.toFixed(0)} mi · {formatHours(s.travel_time_seconds)}{" "}
            drive
          </span>
        </div>
      </div>

      <div className="detail__tiles">
        <div className="tile">
          <span className="tile__label">Distance</span>
          <strong>{s.total_miles.toFixed(0)} mi</strong>
        </div>
        <div className="tile">
          <span className="tile__label">Travel time</span>
          <strong>{formatHours(s.travel_time_seconds)}</strong>
        </div>
        <div className="tile">
          <span className="tile__label">Severe miles</span>
          <strong>{s.severe_miles.toFixed(0)} mi</strong>
        </div>
        <div className="tile">
          <span className="tile__label">Avg risk</span>
          <strong>{s.average_risk.toFixed(2)}</strong>
        </div>
      </div>

      {!demo && <Verdict route={route} />}

      <div className="agent-note">
        <span className="agent-note__icon" aria-hidden>
          <Brain size={15}/>
        </span>
        <p>{whyRecommended(plan, route)}</p>
      </div>

      <div className="timeline">
        <h3 className="timeline__title">Checkpoints to watch</h3>
        {worstCheckpoints.map((cp) => (
          <div className="timeline__row" key={cp.index}>
            <span
              className="timeline__dot"
              style={{ background: RISK_COLOR[cp.risk] }}
              aria-hidden
            />
            <span className="timeline__text">
              {cp.cumulative_miles.toFixed(0)} mi · {cp.risk} ({cp.risk_driver}
              {cp.breakdown.wind_load_adjusted ? ", load-elevated" : ""})
            </span>
            <span className="timeline__time">{formatClock(cp.eta)}</span>
          </div>
        ))}
        <p className="timeline__foot">
          {route.checkpoints.length} checkpoints · high{" "}
          {s.high_miles.toFixed(0)} mi · no-travel{" "}
          {s.no_travel_miles.toFixed(0)} mi
        </p>
      </div>

      {!demo && <RiskTimeline route={route} />}

      {!demo && route.is_recommended && plan.departure_optimizer && onReplanAt && (
        <DepartureOptimizer
          data={plan.departure_optimizer}
          onChoose={onReplanAt}
          disabled={loading}
        />
      )}

      <div className="detail__actions">
        <button
          type="button"
          className="btn btn--outline"
          onClick={onViewOnMap}
          disabled={!onViewOnMap}
        >
          View on map
        </button>
        <button
          type="button"
          className="btn btn--black"
          onClick={() => {
            const data = {demo, origin: plan.origin, destination: plan.destination,
              departure: plan.departure, load_lb:plan.load_lb, route};
            const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
            const a=document.createElement("a");
            a.href=url;
            a.download=demo?"sample-route.json":"selected-route.json";
            a.click();
            setTimeout(()=>URL.revokeObjectURL(url), 1000);
          }}
        >
          Export route
        </button>
      </div>
    </aside>
  );
}
