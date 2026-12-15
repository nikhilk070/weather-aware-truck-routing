import type { Plan, PlanRequest, Suggestion } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

/** Request a routing plan from the backend. */
export async function fetchPlan(req: PlanRequest, signal?: AbortSignal): Promise<Plan> {
  let resp: Response;
  try {
    resp = await fetch(`${API_BASE}/api/plan/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new ApiError("Could not reach the planning service. Is the backend running?", 0);
  }

  if (!resp.ok) {
    const detail = await resp
      .json()
      .then((d) => d.detail || d.error || JSON.stringify(d))
      .catch(() => resp.statusText);
    throw new ApiError(String(detail), resp.status);
  }
  return (await resp.json()) as Plan;
}

/** Autocomplete suggestions for a partial place query. Fails soft to []. */
export async function fetchSuggestions(q: string, signal?: AbortSignal): Promise<Suggestion[]> {
  try {
    const resp = await fetch(`${API_BASE}/api/geocode/?q=${encodeURIComponent(q)}`, { signal });
    if (!resp.ok) return [];
    const data = await resp.json();
    return (data.results ?? []) as Suggestion[];
  } catch {
    return [];
  }
}

/** Reverse-geocode coordinates to a place label (for "use my location"). */
export async function reverseGeocode(lat: number, lng: number): Promise<Suggestion> {
  const resp = await fetch(`${API_BASE}/api/reverse/?lat=${lat}&lng=${lng}`);
  if (!resp.ok) throw new ApiError("Could not resolve your location.", resp.status);
  return (await resp.json()) as Suggestion;
}
