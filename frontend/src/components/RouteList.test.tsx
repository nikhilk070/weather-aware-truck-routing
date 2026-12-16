// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Plan, Route, RouteSummary } from "../types";
import { RouteList } from "./RouteList";

const summary = (over: Partial<RouteSummary>): RouteSummary => ({
  total_miles: 200,
  travel_time_seconds: 3.5 * 3600,
  travel_time_hours: 3.5,
  no_travel_miles: 0,
  severe_miles: 0,
  high_miles: 0,
  moderate_miles: 0,
  low_miles: 200,
  average_risk: 0.2,
  worst_risk: "Low",
  verdict: "Clear",
  ...over,
});
const route = (index: number, label: string, over: Partial<Route> = {}): Route => ({
  index,
  label,
  is_recommended: false,
  distance_miles: 200,
  duration_seconds: 3.5 * 3600,
  geometry: [],
  summary: summary({}),
  checkpoints: [],
  ...over,
});
const place = (label: string) => ({ query: label, label, lat: 0, lng: 0 });
const plan: Plan = {
  origin: place("Dallas, TX"),
  destination: place("Houston, TX"),
  departure: "2026-06-03T12:00:00Z",
  load_lb: 38000,
  sample_interval_miles: 25,
  recommended_index: 1,
  routes: [
    route(0, "Primary", {
      summary: summary({ severe_miles: 40, high_miles: 10, low_miles: 150, worst_risk: "Severe" }),
    }),
    route(1, "Alternate A", { is_recommended: true }),
    route(2, "Alternate B", {
      summary: summary({ no_travel_miles: 12, low_miles: 188, worst_risk: "No Travel" }),
    }),
  ],
  heatmap: { hours: [], cells: [] } as unknown as Plan["heatmap"],
  departure_optimizer: null,
};
const card = (name: RegExp) => screen.getByRole("heading", { name }).closest("article") as HTMLElement;

describe("RouteList", () => {
  it("leads the recommended route with the safest-pick call", () => {
    render(<RouteList plan={plan} selectedRoute={null} onSelect={vi.fn()} />);
    const pick = card(/take alternate a/i);
    expect(within(pick).getByText("Safest pick")).toBeInTheDocument();
    expect(within(pick).getByText("No severe weather on this route.")).toBeInTheDocument();
  });

  it("explains what makes the other routes riskier", () => {
    render(<RouteList plan={plan} selectedRoute={null} onSelect={vi.fn()} />);
    expect(within(card(/^primary$/i)).getByText("Worst: Severe")).toBeInTheDocument();
    expect(within(card(/^primary$/i)).getByText(/40 severe mi, 10 high mi/)).toBeInTheDocument();
    expect(within(card(/alternate b/i)).getByText(/12 mi flagged No Travel/)).toBeInTheDocument();
  });

  it("marks the selected route and reports choices", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onReview = vi.fn();
    render(<RouteList plan={plan} selectedRoute={0} onSelect={onSelect} onReview={onReview} />);

    expect(within(card(/^primary/i)).getByRole("button", { name: "Selected" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(within(card(/alternate b/i)).getByRole("button", { name: "Use this route" }));
    expect(onSelect).toHaveBeenCalledWith(2);
    await user.click(within(card(/alternate b/i)).getByRole("button", { name: "Review" }));
    expect(onReview).toHaveBeenCalledWith(2);
  });

  it("filters by the search box and says when nothing matches", () => {
    const { rerender } = render(
      <RouteList plan={plan} selectedRoute={null} onSelect={vi.fn()} query="alternate b" />,
    );
    expect(screen.getAllByRole("article")).toHaveLength(1);
    rerender(<RouteList plan={plan} selectedRoute={null} onSelect={vi.fn()} query="memphis" />);
    expect(screen.getByText(/no routes match/i)).toBeInTheDocument();
  });
});
