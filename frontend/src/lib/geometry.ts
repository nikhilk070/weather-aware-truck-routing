import type { Route } from "../types";
import { colorForScore } from "./risk";

const EARTH_RADIUS_MI = 3958.7613;

function haversineMi(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const [lat1, lng1] = a;
  const [lat2, lng2] = b;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.sqrt(h));
}

export interface ColoredSegment {
  positions: [number, number][];
  color: string;
}

/**
 * Split a route's true geometry into contiguous, risk-coloured segments.
 *
 * Each geometry vertex is coloured by the risk of the nearest checkpoint (by
 * distance travelled from the origin), then runs of the same colour are merged
 * into polyline segments. Adjacent segments share a boundary vertex so the line
 * renders without visual gaps. This keeps the real road shape while encoding
 * the per-checkpoint risk level directly on the map.
 */
export function buildColoredSegments(route: Route): ColoredSegment[] {
  const geom = route.geometry;
  const checkpoints = route.checkpoints;
  if (geom.length < 2 || checkpoints.length === 0) {
    return geom.length >= 2
      ? [{ positions: geom, color: colorForScore(route.summary.average_risk) }]
      : [];
  }

  // Cumulative distance at each vertex.
  const cumulative: number[] = [0];
  for (let i = 1; i < geom.length; i++) {
    cumulative.push(cumulative[i - 1] + haversineMi(geom[i - 1], geom[i]));
  }

  // Scale geometry distances to the routing engine's road mileage.
  const ratio = (route.summary.total_miles || cumulative[cumulative.length-1]) /
    (cumulative[cumulative.length-1] || 1);
  // Colour each vertex by the nearest checkpoint (checkpoints are ordered).
  const cpMiles = checkpoints.map((c) => c.cumulative_miles);
  const colorAt = (dist: number): string => {
    dist *= ratio;
    let best = 0;
    let bestDelta = Infinity;
    for (let k = 0; k < cpMiles.length; k++) {
      const delta = Math.abs(cpMiles[k] - dist);
      if (delta < bestDelta) {
        bestDelta = delta;
        best = k;
      }
    }
    return colorForScore(checkpoints[best].risk_level);
  };

  const segments: ColoredSegment[] = [];
  let current: ColoredSegment = { positions: [geom[0]], color: colorAt(cumulative[0]) };
  for (let i = 1; i < geom.length; i++) {
    const color = colorAt((cumulative[i - 1] + cumulative[i]) / 2);
    if (color === current.color) {
      current.positions.push(geom[i]);
    } else {
      if(current.positions.length>1) segments.push(current);
      current = { positions: [geom[i-1],geom[i]], color };
    }
  }
  segments.push(current);
  return segments;
}
