import type { PlanRequest } from "../types";

/** The user-facing trip inputs (subset of PlanRequest the form owns). */
export interface TripInput {
  origin: string;
  destination: string;
  departure: string; // ISO 8601
  load_lb: number;
  sample_interval_miles: PlanRequest["sample_interval_miles"];
}

const INTERVALS: PlanRequest["sample_interval_miles"][] = [10, 25, 50];

/** Departure two hours from now on the hour, the planner's default. */
export function defaultDeparture(now = new Date()): string {
  const d = new Date(now);
  d.setHours(d.getHours() + 2, 0, 0, 0);
  return d.toISOString();
}

/** The sample trip the planner opens with (matches the offline sample plan). */
export function defaultTrip(now = new Date()): TripInput {
  return {
    origin: "Fort Worth, TX",
    destination: "Austin, TX",
    departure: defaultDeparture(now),
    load_lb: 41200,
    sample_interval_miles: 25,
  };
}

/** Build the API request body for a trip. */
export function toPlanRequest(t: TripInput): PlanRequest {
  return {
    origin: t.origin.trim(),
    destination: t.destination.trim(),
    departure: t.departure,
    load_lb: t.load_lb,
    sample_interval_miles: t.sample_interval_miles,
    heatmap_hours: 48,
  };
}

// ---- Shareable URLs -------------------------------------------------------

/** Encode a trip into URL query params so a plan can be bookmarked/shared. */
export function tripToQuery(t: TripInput): string {
  const p = new URLSearchParams({
    o: t.origin,
    d: t.destination,
    t: t.departure,
    w: String(t.load_lb),
    s: String(t.sample_interval_miles),
  });
  return p.toString();
}

/**
 * Parse a trip from a URL query string, or null if it isn't fully specified.
 * Malformed values fall back to defaults rather than producing a request the
 * backend would reject.
 */
export function tripFromQuery(search: string, now = new Date()): TripInput | null {
  const p = new URLSearchParams(search);
  const origin = p.get("o")?.trim();
  const destination = p.get("d")?.trim();
  if (!origin || !destination) return null;
  const departure = p.get("t");
  const validDeparture = departure && !Number.isNaN(Date.parse(departure));
  const load = Number(p.get("w"));
  const interval = Number(p.get("s")) as PlanRequest["sample_interval_miles"];
  return {
    origin,
    destination,
    departure: validDeparture ? new Date(departure).toISOString() : defaultDeparture(now),
    load_lb: Number.isFinite(load) && load >= 0 && load <= 200_000 ? load : 0,
    sample_interval_miles: INTERVALS.includes(interval) ? interval : 25,
  };
}

/** Relative URL that opens the planner on this trip. */
export function tripPath(t: TripInput, pathname = window.location.pathname): string {
  return `${pathname}?${tripToQuery(t)}#planner`;
}

/** Update the address bar without reloading, so the current plan is shareable. */
export function syncUrl(t: TripInput): void {
  window.history.replaceState(null, "", tripPath(t));
}

/** Absolute link to share a planned trip. */
export function shareUrl(t: TripInput): string {
  return `${window.location.origin}${tripPath(t)}`;
}

// ---- Recent trips (localStorage) ------------------------------------------

const RECENTS_KEY = "watr.recents";
const MAX_RECENTS = 6;

function isTrip(value: unknown): value is TripInput {
  const t = value as TripInput;
  return (
    !!t &&
    typeof t.origin === "string" &&
    typeof t.destination === "string" &&
    typeof t.departure === "string" &&
    typeof t.load_lb === "number" &&
    INTERVALS.includes(t.sample_interval_miles)
  );
}

export function loadRecents(): TripInput[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isTrip).slice(0, MAX_RECENTS) : [];
  } catch {
    return [];
  }
}

export function pushRecent(trip: TripInput): TripInput[] {
  const key = (t: TripInput) => `${t.origin}|${t.destination}`.toLowerCase();
  const existing = loadRecents().filter((t) => key(t) !== key(trip));
  const next = [trip, ...existing].slice(0, MAX_RECENTS);
  try {
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    /* storage full or disabled: recents are a convenience only */
  }
  return next;
}
