/**
 * Wire types mirroring the Django API's JSON response (see
 * backend/routing/serializers.py). Kept in one place so a backend shape change
 * surfaces as a compile error here.
 */

export type RiskLabel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";
export type VerdictLabel = "Clear" | "Caution" | "Avoid" | "Do Not Travel";

export interface PlanRequest {
  origin: string;
  destination: string;
  departure: string; // ISO 8601
  load_lb: number;
  sample_interval_miles: 10 | 25 | 50;
  heatmap_hours: number;
}

export interface Weather {
  time: string;
  wind_mph: number;
  rain_in_per_hr: number;
  snow_in_per_hr: number;
  temperature_f: number | null;
  available: boolean;
}

export interface Breakdown {
  wind: RiskLabel;
  rain: RiskLabel;
  snow: RiskLabel;
  wind_load_adjusted: boolean;
}

export interface Checkpoint {
  index: number;
  lat: number;
  lng: number;
  cumulative_miles: number;
  segment_miles: number;
  eta: string;
  weather: Weather;
  risk: RiskLabel;
  risk_level: number;
  risk_driver: "wind" | "rain" | "snow";
  breakdown: Breakdown;
}

export interface RouteSummary {
  total_miles: number;
  travel_time_seconds: number;
  travel_time_hours: number;
  no_travel_miles: number;
  severe_miles: number;
  high_miles: number;
  moderate_miles: number;
  low_miles: number;
  average_risk: number;
  worst_risk: RiskLabel;
  verdict: VerdictLabel;
}

export interface DepartureOption {
  offset_hours: number;
  departure: string;
  no_travel_miles: number;
  severe_miles: number;
  high_miles: number;
  average_risk: number;
  worst_risk: RiskLabel;
  verdict: VerdictLabel;
}

export interface DepartureOptimizer {
  base_departure: string;
  best_offset_hours: number;
  options: DepartureOption[];
}

export interface Route {
  index: number;
  label: string;
  is_recommended: boolean;
  distance_miles: number;
  duration_seconds: number;
  geometry: [number, number][]; // [lat, lng]
  summary: RouteSummary;
  checkpoints: Checkpoint[];
}

export interface Place {
  query: string;
  label: string;
  lat: number;
  lng: number;
}

export interface HeatmapCell {
  lat: number;
  lng: number;
  risk_scores: number[]; // index = forecast hour offset (0..horizon)
  wind_mph: number[];
  precip_in: number[];
}

export interface Heatmap {
  base_time: string;
  horizon_hours: number;
  cells: HeatmapCell[];
}

export interface Plan {
  origin: Place;
  destination: Place;
  departure: string;
  load_lb: number;
  sample_interval_miles: number;
  recommended_index: number;
  routes: Route[];
  heatmap: Heatmap;
  departure_optimizer: DepartureOptimizer | null;
}

export interface Suggestion {
  query: string;
  label: string;
  /** Null when the provider (Google autocomplete) returns text only. */
  lat: number | null;
  lng: number | null;
}
