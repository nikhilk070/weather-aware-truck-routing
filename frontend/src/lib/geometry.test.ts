import { describe, expect, it } from "vitest";
import { example } from "../example";
import { buildColoredSegments } from "./geometry";
import { RISK_COLOR } from "./risk";

describe("buildColoredSegments", () => {
  const route = example.routes[1]; // Via I-35: Low -> Severe -> Low

  it("covers the whole geometry without gaps", () => {
    const segs = buildColoredSegments(route);
    expect(segs[0].positions[0]).toEqual(route.geometry[0]);
    expect(segs[segs.length - 1].positions.at(-1)).toEqual(route.geometry.at(-1));
    for (let i = 1; i < segs.length; i++) {
      // Adjacent segments share their boundary vertex.
      expect(segs[i].positions[0]).toEqual(segs[i - 1].positions.at(-1));
    }
  });

  it("colours by checkpoint risk and merges equal runs", () => {
    const segs = buildColoredSegments(route);
    const colors = segs.map((s) => s.color);
    expect(colors).toContain(RISK_COLOR.Severe);
    for (let i = 1; i < colors.length; i++) expect(colors[i]).not.toBe(colors[i - 1]);
  });

  it("handles routes without checkpoints or geometry", () => {
    expect(buildColoredSegments({ ...route, checkpoints: [] })).toHaveLength(1);
    expect(buildColoredSegments({ ...route, geometry: [] })).toEqual([]);
  });
});
