import type { RiskLabel, VerdictLabel } from "../types";

/**
 * Single source of truth for risk colours and ordering, shared by the map,
 * cards, legend, and heatmap so the whole UI reads as one system.
 * Palette is colour-blind-aware (blue -> green -> amber -> red -> purple) and
 * works on the map's light tiles.
 */
export const RISK_ORDER: RiskLabel[] = ["Low", "Moderate", "High", "Severe", "No Travel"];

export const RISK_COLOR: Record<RiskLabel, string> = {
  Low: "#2a9d8f",
  Moderate: "#e9c46a",
  High: "#f4a261",
  Severe: "#e63946",
  "No Travel": "#7209b7",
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

/** Driver-facing go/no-go verdict styling. */
export const VERDICT_COLOR: Record<VerdictLabel, string> = {
  Clear: "#2a9d8f",
  Caution: "#e9c46a",
  Avoid: "#e63946",
  "Do Not Travel": "#7209b7",
};

export const VERDICT_ICON: Record<VerdictLabel, string> = {
  Clear: "✓",
  Caution: "!",
  Avoid: "⚠",
  "Do Not Travel": "⛔",
};
