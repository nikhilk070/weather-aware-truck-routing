import type { Plan, PlanRequest, Suggestion } from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE ?? "http://localhost:8000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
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
    const body: unknown = await resp.json().catch(() => null);
    throw new ApiError(describeError(body, resp), resp.status);
  }
  try {
    return (await resp.json()) as Plan;
  } catch {
    throw new ApiError("The planning service sent an unreadable response.", resp.status);
  }
}

/**
 * Turn an error body into one readable sentence: DRF `{"detail": ...}`, our
 * `{"error": ...}`, or field validation errors `{"origin": ["..."]}`.
 */
export function describeError(body: unknown, resp: Pick<Response, "status" | "statusText">): string {
  const fallback = `The planning service returned an error (${resp.status}${
    resp.statusText ? ` ${resp.statusText}` : ""
  }).`;
  if (!body || typeof body !== "object") return fallback;
  const record = body as Record<string, unknown>;
  for (const key of ["detail", "error"]) {
    if (typeof record[key] === "string" && record[key]) return sentence(record[key] as string);
  }
  const fields = Object.entries(record)
    .map(([field, value]) => {
      const msg = Array.isArray(value) ? value.join(" ") : typeof value === "string" ? value : "";
      if (!msg) return "";
      const name = field === "non_field_errors" ? "" : `${field.replace(/_/g, " ")}: `;
      return sentence(`${name}${msg}`);
    })
    .filter(Boolean);
  return fields.length ? fields.join(" ") : fallback;
}

function sentence(text: string): string {
  const t = text.trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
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
