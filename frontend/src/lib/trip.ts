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

// ---- Departure field ---------------------------------------------------------

/** The API only plans departures inside the weather forecast's range. */
export const DEPARTURE_DAYS_AGO = 2;
export const DEPARTURE_DAYS_AHEAD = 10;
const DAY_MS = 86_400_000;

/** ISO instant -> value for <input type="datetime-local"> (local wall-clock time). */
export function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

/** datetime-local value -> ISO instant; null while the value is incomplete. */
export function fromLocalInput(value: string): string | null {
  // Date parsing is lenient ("2026-06-" is accepted), so check the shape.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value)) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** The departure input's min and max, as datetime-local values. */
export function departureLimits(now = Date.now()): { min: string; max: string } {
  const at = (days: number) => toLocalInput(new Date(now + days * DAY_MS).toISOString());
  return { min: at(-DEPARTURE_DAYS_AGO), max: at(DEPARTURE_DAYS_AHEAD) };
}

/** A trip handed to the planner from elsewhere (the fleet map's search). */
export interface TripRequest {
  trip: TripInput;
  /** New for every request, so planning the same trip twice still runs. */
  id: number;
}
