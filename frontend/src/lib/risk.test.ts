import { describe, expect, it } from "vitest";
import { example } from "../example";
import { colorForScore, RISK_COLOR, VERDICT_COLOR, verdictFor } from "./risk";

describe("verdictFor (mirrors backend routing/domain/risk.py verdict_for)", () => {
  it("prioritises the worst mileage present", () => {
    expect(verdictFor(0, 0, 0)).toBe("Clear");
    expect(verdictFor(0, 0, 3)).toBe("Caution");
    expect(verdictFor(0, 1, 3)).toBe("Avoid");
    expect(verdictFor(0.1, 1, 3)).toBe("Do Not Travel");
  });

  it("reuses the risk palette for verdicts", () => {
    expect(VERDICT_COLOR.Clear).toBe(RISK_COLOR.Low);
    expect(VERDICT_COLOR["Do Not Travel"]).toBe(RISK_COLOR["No Travel"]);
  });
});

describe("colorForScore", () => {
  it("clamps and rounds to a risk level", () => {
    expect(colorForScore(-1)).toBe(RISK_COLOR.Low);
    expect(colorForScore(1.4)).toBe(RISK_COLOR.Moderate);
    expect(colorForScore(9)).toBe(RISK_COLOR["No Travel"]);
  });
});

describe("offline sample plan", () => {
  it("has the API shape the planner expects", () => {
    expect(example.routes.some((r) => r.index === example.recommended_index)).toBe(true);
    expect(example.departure_optimizer).toBeNull();
    expect(example.heatmap.cells.every((c) => c.risk_scores.length === 49)).toBe(true);
    for (const r of example.routes) {
      const s = r.summary;
      expect(s.verdict).toBe(verdictFor(s.no_travel_miles, s.severe_miles, s.high_miles));
    }
  });
});
