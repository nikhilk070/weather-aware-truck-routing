import { VERDICT_COLOR, VERDICT_ICON } from "../lib/risk";
import { useUnits } from "../lib/units";
import type { Route } from "../types";

const MESSAGE: Record<string, string> = {
  Clear: "Clear to travel — no elevated weather risk on the recommended route.",
  Caution: "Travel with caution — some high-risk miles ahead.",
  Avoid: "Consider waiting — severe weather on the route.",
  "Do Not Travel": "Do not travel — conditions are impassable for this load.",
};

/** Headline go/no-go for the recommended route — the first thing a driver reads. */
export function VerdictBanner({ route }: { route: Route }) {
  const units = useUnits();
  const v = route.summary.verdict;
  const s = route.summary;
  const color = VERDICT_COLOR[v];

  return (
    <div className="verdict" style={{ ["--verdict" as string]: color }}>
      <div className="verdict__icon" style={{ background: color }}>
        {VERDICT_ICON[v]}
      </div>
      <div className="verdict__body">
        <div className="verdict__title">
          {v}
          <span className="verdict__route">· {route.label}</span>
        </div>
        <p className="verdict__msg">{MESSAGE[v]}</p>
        <div className="verdict__stats">
          <span>{units.distanceStr(s.total_miles)}</span>
          {s.no_travel_miles > 0 && (
            <span className="verdict__flag">{units.distanceStr(s.no_travel_miles)} no-travel</span>
          )}
          {s.severe_miles > 0 && (
            <span className="verdict__flag">{units.distanceStr(s.severe_miles)} severe</span>
          )}
          {s.high_miles > 0 && <span>{units.distanceStr(s.high_miles)} high</span>}
        </div>
      </div>
    </div>
  );
}
