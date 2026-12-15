import type { RiskLabel } from "../types";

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
