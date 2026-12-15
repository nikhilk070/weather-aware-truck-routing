import type { Plan, PlanRequest } from "./types";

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
