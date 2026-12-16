// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TripSearch } from "./TripSearch";

// Place suggestions come from the backend; the search works without them.
vi.mock("../api", () => ({
  fetchSuggestions: vi.fn().mockResolvedValue([]),
  reverseGeocode: vi.fn(),
}));

const openSearch = async () => {
  const user = userEvent.setup();
  const onPlan = vi.fn();
  render(<TripSearch onPlan={onPlan} />);
  await user.click(screen.getByRole("button", { name: /where to\?/i }));
  return { user, onPlan };
};

describe("TripSearch", () => {
  it("starts as a small pill", () => {
    render(<TripSearch onPlan={vi.fn()} />);
    expect(screen.getByRole("button", { name: /where to\?/i })).toBeInTheDocument();
    expect(screen.queryByRole("form")).not.toBeInTheDocument();
  });

  it("opens a form with the cursor in From", async () => {
    await openSearch();
    expect(screen.getByRole("form", { name: "Plan a trip" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "From" })).toHaveFocus();
  });

  it("hands the trip to the planner", async () => {
    const { user, onPlan } = await openSearch();
    await user.type(screen.getByRole("combobox", { name: "From" }), "Dallas, TX");
    await user.type(screen.getByRole("combobox", { name: "To" }), "Houston, TX");
    const load = screen.getByRole("spinbutton", { name: "Load (lb)" });
    await user.clear(load);
    await user.type(load, "38000");
    await user.click(screen.getByRole("button", { name: /find safest route/i }));

    expect(onPlan).toHaveBeenCalledOnce();
    expect(onPlan.mock.calls[0][0]).toMatchObject({
      origin: "Dallas, TX",
      destination: "Houston, TX",
      load_lb: 38000,
      sample_interval_miles: 25,
    });
  });

  it("asks for real places instead of planning blanks", async () => {
    const { user, onPlan } = await openSearch();
    await user.type(screen.getByRole("combobox", { name: "From" }), "   ");
    await user.type(screen.getByRole("combobox", { name: "To" }), "   ");
    await user.click(screen.getByRole("button", { name: /find safest route/i }));

    expect(onPlan).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent(/where the trip starts/i);
  });

  it("closes with the close button and keeps what was typed", async () => {
    const { user } = await openSearch();
    await user.type(screen.getByRole("combobox", { name: "From" }), "Austin, TX");
    await user.click(screen.getByRole("button", { name: /close trip search/i }));
    expect(screen.queryByRole("form")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /where to\?/i }));
    expect(screen.getByRole("combobox", { name: "From" })).toHaveValue("Austin, TX");
  });
});
