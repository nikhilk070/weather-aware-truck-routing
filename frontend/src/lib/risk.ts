import type { RiskLabel, VerdictLabel } from "../types";

/**
 * Single source of truth for risk colours and ordering, shared by the map,
 * cards, legend, and heatmap so the whole UI reads as one system.
 * Palette is colour-blind-aware (teal -> ochre -> burnt orange -> red -> purple) and
 * works on the map's light tiles.
 */
export const RISK_ORDER: RiskLabel[] = ["Low", "Moderate", "High", "Severe", "No Travel"];

export const RISK_COLOR: Record<RiskLabel, string> = {
  Low: "#0f766e",
  Moderate: "#a16207",
  High: "#c2410c",
  Severe: "#b91c1c",
  "No Travel": "#6d28d9",
};

export const RISK_LEVEL: Record<RiskLabel, number> = {
  Low: 0,
  Moderate: 1,
  High: 2,
  Severe: 3,
  "No Travel": 4,
};

/** Map a numeric risk score (0..4) to a colour, interpolation-free. */
export function colorForScore(score: number): string {
  const idx = Math.max(0, Math.min(4, Math.round(score)));
  return RISK_COLOR[RISK_ORDER[idx]];
}

export function formatHours(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * Go/no-go verdict for a whole route. Mirrors the backend's `verdict_for`
 * (routing/domain/risk.py) so the offline sample plan carries the same field
 * the API returns.
 */
export function verdictFor(
  noTravelMiles: number,
  severeMiles: number,
  highMiles: number,
): VerdictLabel {
  if (noTravelMiles > 0) return "Do Not Travel";
  if (severeMiles > 0) return "Avoid";
  if (highMiles > 0) return "Caution";
  return "Clear";
}

/** Verdicts reuse the risk palette: each maps to the risk level that triggers it. */
export const VERDICT_RISK: Record<VerdictLabel, RiskLabel> = {
  Clear: "Low",
  Caution: "High",
  Avoid: "Severe",
  "Do Not Travel": "No Travel",
};

export const VERDICT_COLOR: Record<VerdictLabel, string> = {
  Clear: RISK_COLOR.Low,
  Caution: RISK_COLOR.High,
  Avoid: RISK_COLOR.Severe,
  "Do Not Travel": RISK_COLOR["No Travel"],
};

export const VERDICT_MESSAGE: Record<VerdictLabel, string> = {
  Clear: "No elevated weather risk on this route for this load.",
  Caution: "High-risk miles ahead. Brief the driver before departure.",
  Avoid: "Severe weather on the route. Consider waiting or another route.",
  "Do Not Travel": "Conditions are impassable for this load. Do not dispatch.",
};
