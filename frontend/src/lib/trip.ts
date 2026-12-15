import type { PlanRequest } from "../types";

/** The user-facing trip inputs (subset of PlanRequest the form owns). */
export interface TripInput {
  origin: string;
  destination: string;
  departure: string; // ISO 8601
  load_lb: number;
  sample_interval_miles: PlanRequest["sample_interval_miles"];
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

/** Parse a trip from the current URL, or null if it isn't fully specified. */
export function tripFromQuery(search: string): TripInput | null {
  const p = new URLSearchParams(search);
  const origin = p.get("o");
  const destination = p.get("d");
  if (!origin || !destination) return null;
  const interval = Number(p.get("s")) as PlanRequest["sample_interval_miles"];
  return {
    origin,
    destination,
    departure: p.get("t") || new Date().toISOString(),
    load_lb: Number(p.get("w")) || 0,
    sample_interval_miles: [10, 25, 50].includes(interval) ? interval : 25,
  };
}

/** Update the address bar without reloading (so the page is shareable). */
export function syncUrl(t: TripInput): void {
  const url = `${window.location.pathname}?${tripToQuery(t)}`;
  window.history.replaceState(null, "", url);
}

// ---- Recent trips (localStorage) ------------------------------------------

const RECENTS_KEY = "watr.recents";
const MAX_RECENTS = 6;

export function loadRecents(): TripInput[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    return raw ? (JSON.parse(raw) as TripInput[]) : [];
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
    /* ignore */
  }
  return next;
}
