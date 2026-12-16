import { formatClock, formatHours } from "../lib/risk";
import type { Plan } from "../types";

/**
 * Print-only driver trip sheet. Hidden on screen (CSS), laid out for paper/PDF
 * via the browser's "Print → Save as PDF". Lists the recommended route's
 * checkpoints with ETA and conditions so a driver can carry it in the cab.
 */
export function PrintSheet({ plan }: { plan: Plan }) {
  const route = plan.routes.find((r) => r.index === plan.recommended_index) ?? plan.routes[0];
  if (!route) return null;
  const s = route.summary;

  return (
    <div className="printsheet" aria-hidden>
      <header className="printsheet__head">
        <h1>Driver trip sheet</h1>
        <div className="printsheet__verdict">{s.verdict}</div>
      </header>

      <table className="printsheet__meta">
        <tbody>
          <tr>
            <th>From</th>
            <td>{plan.origin.label}</td>
          </tr>
          <tr>
            <th>To</th>
            <td>{plan.destination.label}</td>
          </tr>
          <tr>
            <th>Departure</th>
            <td>{formatClock(plan.departure)}</td>
          </tr>
          <tr>
            <th>Load</th>
            <td>{plan.load_lb.toLocaleString()} lb</td>
          </tr>
          <tr>
            <th>Route</th>
            <td>
              {route.label}: {s.total_miles.toFixed(0)} mi · {formatHours(s.travel_time_seconds)} · avg risk{" "}
              {s.average_risk.toFixed(2)} · worst {s.worst_risk}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="printsheet__cps">
        <thead>
          <tr>
            <th>Mile</th>
            <th>ETA</th>
            <th>Risk</th>
            <th>Wind</th>
            <th>Rain</th>
            <th>Snow</th>
            <th>Temp</th>
          </tr>
        </thead>
        <tbody>
          {route.checkpoints.map((cp) => (
            <tr key={cp.index}>
              <td>{cp.cumulative_miles.toFixed(0)} mi</td>
              <td>{formatClock(cp.eta)}</td>
              <td>
                {cp.risk}
                {cp.breakdown.wind_load_adjusted ? " (load)" : ""}
              </td>
              {cp.weather.available ? (
                <>
                  <td>{cp.weather.wind_mph.toFixed(0)} mph</td>
                  <td>{cp.weather.rain_in_per_hr.toFixed(2)} in/hr</td>
                  <td>{cp.weather.snow_in_per_hr.toFixed(2)} in/hr</td>
                  <td>
                    {cp.weather.temperature_f === null ? "–" : `${cp.weather.temperature_f.toFixed(0)}°F`}
                  </td>
                </>
              ) : (
                <td colSpan={4}>Forecast unavailable</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="printsheet__foot">
        Risk reflects weather and load at each checkpoint&rsquo;s estimated arrival time. Check conditions
        before departure. Not for turn-by-turn navigation.
      </footer>
    </div>
  );
}
