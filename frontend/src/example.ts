import type { Plan, Route } from "./types";
import { RISK_ORDER, verdictFor } from "./lib/risk";

// Synthetic checkpoints and forecast for the offline UI. Real trips go through POST /api/plan/.
const start = new Date();
start.setHours(start.getHours() + 2, 0, 0, 0);
const stamp = (hour: number) => new Date(+start + hour * 3600000).toISOString();
const origin = {
  label: "Fort Worth, TX",
  query: "Fort Worth",
  lat: 32.755,
  lng: -97.33,
};
const destination = {
  label: "Austin, TX",
  query: "Austin",
  lat: 30.267,
  lng: -97.74,
};
function sample(
  index: number,
  label: string,
  miles: number,
  minutes: number,
  waypoints: Route["geometry"],
  scores: number[],
): Route {
  const geometry: Route["geometry"] = [
    [origin.lat, origin.lng],
    ...waypoints,
    [destination.lat, destination.lng],
  ];
  const length = miles / (geometry.length - 1);
  const byRisk = (level: number) =>
    scores.slice(0, -1).filter((n) => n === level).length * length;
  return {
    index,
    label,
    is_recommended: index === 0,
    geometry,
    distance_miles: miles,
    duration_seconds: minutes * 60,
    summary: {
      total_miles: miles,
      travel_time_seconds: minutes * 60,
      travel_time_hours: minutes / 60,
      no_travel_miles: byRisk(4),
      severe_miles: byRisk(3),
      high_miles: byRisk(2),
      moderate_miles: byRisk(1),
      low_miles: byRisk(0),
      average_risk:
        scores.slice(0, -1).reduce((a, b) => a + b, 0) / (scores.length - 1),
      worst_risk: RISK_ORDER[Math.max(...scores)],
      verdict: verdictFor(byRisk(4), byRisk(3), byRisk(2)),
    },
    checkpoints: geometry.map(([lat, lng], i) => {
      const level = scores[i],
        eta = stamp((i * minutes) / 60 / (geometry.length - 1));
      return {
        index: i,
        lat,
        lng,
        cumulative_miles: i * length,
        segment_miles: i === scores.length - 1 ? 0 : length,
        eta,
        risk_level: level,
        risk: RISK_ORDER[level],
        risk_driver: "wind",
        weather: {
          time: eta,
          wind_mph: 10 + level * 12,
          rain_in_per_hr: level * 0.07,
          snow_in_per_hr: 0,
          temperature_f: 62 - i,
          available: true,
        },
        breakdown: {
          wind: RISK_ORDER[level],
          rain: level > 1 ? "Moderate" : "Low",
          snow: "Low",
          wind_load_adjusted: level > 1,
        },
      };
    }),
  };
}
const routes = [
  sample(
    0,
    "Via TX-6",
    200,
    205,
    [
      [32.35, -97.39],
      [32.03, -97.58],
      [31.78, -97.57],
      [31.46, -97.74],
      [31.13, -97.72],
      [30.86, -97.59],
      [30.62, -97.68],
    ],
    [0, 0, 1, 1, 0, 0, 1, 0, 0],
  ),
  sample(
    1,
    "Via I-35",
    186,
    243,
    [
      [32.37, -97.27],
      [32.01, -97.1],
      [31.75, -97.1],
      [31.55, -97.13],
      [31.1, -97.35],
      [30.87, -97.61],
      [30.63, -97.68],
    ],
    [0, 1, 2, 3, 3, 2, 1, 0, 0],
  ),
  sample(
    2,
    "Via US-281",
    225,
    261,
    [
      [32.45, -97.78],
      [32.22, -98.2],
      [31.99, -98.17],
      [31.7, -98.12],
      [31.44, -98.17],
      [31.07, -98.18],
      [30.75, -98.23],
      [30.5, -97.83],
    ],
    [0, 0, 1, 1, 2, 3, 2, 0, 0, 0],
  ),
];
export const example: Plan = {
  origin,
  destination,
  departure: stamp(0),
  load_lb: 41200,
  sample_interval_miles: 25,
  routes,
  recommended_index: 0,
  // The departure optimizer is computed server-side; the offline sample has none.
  departure_optimizer: null,
  heatmap: {
    base_time: stamp(0),
    horizon_hours: 48,
    cells: Array.from({ length: 140 }, (_, i) => {
      const lat = 30 + Math.floor(i / 10) * 0.23,
        lng = -98.65 + (i % 10) * 0.27;
      const risk_scores = Array.from(
        { length: 49 },
        (_, h) =>
          3.8 *
          Math.exp(
            -3 *
              ((lat - 31.6 - 0.55 * Math.sin(h / 6)) ** 2 +
                (lng + 97.15 + 0.85 * Math.sin(h / 9)) ** 2),
          ),
      );
      return {
        lat,
        lng,
        risk_scores,
        wind_mph: risk_scores.map((r) => 6 + 11 * r),
        precip_in: risk_scores.map((r) => (r * r) / 21),
      };
    }),
  },
};
