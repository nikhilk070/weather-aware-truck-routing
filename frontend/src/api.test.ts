import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, describeError, fetchPlan, fetchSuggestions } from "./api";
import type { PlanRequest } from "./types";

const req: PlanRequest = {
  origin: "Denver, CO",
  destination: "Salt Lake City, UT",
  departure: "2026-11-15T09:00:00.000Z",
  load_lb: 42000,
  sample_interval_miles: 25,
  heatmap_hours: 48,
};

const respond = (status: number, body: string, statusText = "") =>
  vi.fn().mockResolvedValue(new Response(body, { status, statusText }));

afterEach(() => vi.unstubAllGlobals());

describe("fetchPlan", () => {
  it("POSTs the request as JSON to /api/plan/", async () => {
    const fetch = respond(200, JSON.stringify({ routes: [] }));
    vi.stubGlobal("fetch", fetch);
    await fetchPlan(req);
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/plan\/$/);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(req);
  });

  it("explains an unreachable backend", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await expect(fetchPlan(req)).rejects.toThrow(/Could not reach the planning service/);
  });

  it("re-throws aborts untouched so callers can ignore them", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new DOMException("aborted", "AbortError")));
    await expect(fetchPlan(req)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("turns field validation errors into sentences", async () => {
    vi.stubGlobal("fetch", respond(400, '{"sample_interval_miles":["\\"7\\" is not a valid choice."]}'));
    const err = await fetchPlan(req).then(
      () => {
        throw new Error("expected a rejection");
      },
      (e: unknown) => e as ApiError,
    );
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.message).toBe('Sample interval miles: "7" is not a valid choice.');
  });

  it("reports unreadable success bodies", async () => {
    vi.stubGlobal("fetch", respond(200, "{nope"));
    await expect(fetchPlan(req)).rejects.toThrow(/unreadable response/);
  });
});

describe("describeError", () => {
  it("prefers detail, then error, then fields", () => {
    const r = { status: 502, statusText: "Bad Gateway" };
    expect(describeError({ detail: "no location found for 'x'" }, r)).toBe("No location found for 'x'");
    expect(describeError({ error: "boom" }, r)).toBe("Boom");
    expect(describeError({ non_field_errors: ["Origin and destination match."] }, r)).toBe(
      "Origin and destination match.",
    );
    expect(describeError(null, r)).toBe("The planning service returned an error (502 Bad Gateway).");
  });
});

describe("fetchSuggestions", () => {
  it("fails soft to an empty list", async () => {
    vi.stubGlobal("fetch", respond(500, "oops"));
    expect(await fetchSuggestions("Den")).toEqual([]);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    expect(await fetchSuggestions("Den")).toEqual([]);
  });

  it("encodes the query", async () => {
    const fetch = respond(200, '{"results":[]}');
    vi.stubGlobal("fetch", fetch);
    await fetchSuggestions("Fort Worth, TX");
    expect(String(fetch.mock.calls[0][0])).toMatch(/\/api\/geocode\/\?q=Fort%20Worth%2C%20TX$/);
  });
});
