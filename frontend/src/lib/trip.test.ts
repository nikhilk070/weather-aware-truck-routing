import { beforeEach, describe, expect, it } from "vitest";
import {
  defaultDeparture,
  defaultTrip,
  departureLimits,
  fromLocalInput,
  loadRecents,
  pushRecent,
  toLocalInput,
  toPlanRequest,
  tripFromQuery,
  tripPath,
  tripToQuery,
  type TripInput,
} from "./trip";

const NOW = new Date("2026-11-14T12:42:00Z");
const trip: TripInput = {
  origin: "Denver, CO",
  destination: "Salt Lake City, UT",
  departure: "2026-11-15T09:00:00.000Z",
  load_lb: 42000,
  sample_interval_miles: 50,
};

describe("defaults", () => {
  it("departs two hours from now, on the hour", () => {
    const d = new Date(defaultDeparture(NOW));
    expect(d.getTime() - NOW.getTime()).toBeGreaterThan(60 * 60_000);
    expect(d.getMinutes()).toBe(0);
    expect(d.getSeconds()).toBe(0);
  });

  it("matches the offline sample trip", () => {
    expect(defaultTrip(NOW)).toMatchObject({
      origin: "Fort Worth, TX",
      destination: "Austin, TX",
      load_lb: 41200,
      sample_interval_miles: 25,
    });
  });
});

describe("toPlanRequest", () => {
  it("builds exactly the POST /api/plan/ contract", () => {
    const req = toPlanRequest({ ...trip, origin: "  Denver, CO " });
    expect(req).toEqual({
      origin: "Denver, CO",
      destination: "Salt Lake City, UT",
      departure: "2026-11-15T09:00:00.000Z",
      load_lb: 42000,
      sample_interval_miles: 50,
      heatmap_hours: 48,
    });
  });
});

describe("share URLs", () => {
  it("round-trips a trip through the query string", () => {
    expect(tripFromQuery(`?${tripToQuery(trip)}`, NOW)).toEqual(trip);
  });

  it("opens the planner", () => {
    expect(tripPath(trip, "/")).toMatch(/^\/\?o=Denver.*#planner$/);
  });

  it("needs both origin and destination", () => {
    expect(tripFromQuery("?o=Denver", NOW)).toBeNull();
    expect(tripFromQuery("?o=%20&d=Austin", NOW)).toBeNull();
    expect(tripFromQuery("", NOW)).toBeNull();
  });

  it("falls back to safe values for malformed params", () => {
    const t = tripFromQuery("?o=A&d=B&t=not-a-date&w=-5&s=7", NOW)!;
    expect(t.departure).toBe(defaultDeparture(NOW));
    expect(t.load_lb).toBe(0);
    expect(t.sample_interval_miles).toBe(25);
  });
});

describe("recent trips", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  });

  it("puts the newest first and de-duplicates by place pair", () => {
    pushRecent(trip);
    pushRecent({ ...trip, origin: "Austin, TX" });
    const next = pushRecent({ ...trip, load_lb: 1 });
    expect(next.map((t) => t.origin)).toEqual(["Denver, CO", "Austin, TX"]);
    expect(next[0].load_lb).toBe(1);
  });

  it("keeps at most six", () => {
    for (let i = 0; i < 9; i++) pushRecent({ ...trip, origin: `Town ${i}` });
    expect(loadRecents()).toHaveLength(6);
  });

  it("ignores corrupt storage", () => {
    localStorage.setItem("watr.recents", "{oops");
    expect(loadRecents()).toEqual([]);
    localStorage.setItem("watr.recents", JSON.stringify([{ origin: 1 }, trip]));
    expect(loadRecents()).toEqual([trip]);
  });
});

describe("departure input helpers", () => {
  it("round-trips an instant through the datetime-local format", () => {
    const iso = new Date(2026, 5, 3, 7, 5).toISOString();
    expect(toLocalInput(iso)).toBe("2026-06-03T07:05");
    expect(fromLocalInput("2026-06-03T07:05")).toBe(iso);
  });

  it("rejects incomplete or invalid values", () => {
    expect(toLocalInput("not a date")).toBe("");
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("2026-06-")).toBeNull();
  });

  it("allows departures from two days ago to ten days ahead", () => {
    const now = new Date(2026, 5, 10, 12, 0).getTime();
    expect(departureLimits(now)).toEqual({
      min: "2026-06-08T12:00",
      max: "2026-06-20T12:00",
    });
  });
});
