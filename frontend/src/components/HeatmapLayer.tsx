import L from "leaflet";
import "leaflet.heat";
import { useEffect, useMemo } from "react";
import { useMap } from "react-leaflet";
import type { Heatmap } from "../types";
import type { HeatmapMetric } from "./HeatmapControls";

interface Props {
  heatmap: Heatmap;
  metric: HeatmapMetric;
  hour: number;
  visible: boolean;
}

// Normalisation ceilings so each metric maps onto the 0..1 heat intensity.
const CEIL: Record<HeatmapMetric, number> = { risk: 4, wind: 60, precip: 1 };

const GRADIENT = {
  0.0: "#2a9d8f",
  0.25: "#e9c46a",
  0.5: "#f4a261",
  0.75: "#e63946",
  1.0: "#7209b7",
};

/**
 * Renders the weather heatmap via leaflet.heat. The full 0..48h cube is already
 * in memory, so changing the forecast hour only re-points the existing layer —
 * no network round-trip — which keeps the slider smooth.
 */
export function HeatmapLayer({ heatmap, metric, hour, visible }: Props) {
  const map = useMap();

  const points = useMemo<[number, number, number][]>(() => {
    const ceil = CEIL[metric];
    return heatmap.cells.map((cell) => {
      const series =
        metric === "risk"
          ? cell.risk_scores
          : metric === "wind"
            ? cell.wind_mph
            : cell.precip_in;
      const raw = series[Math.min(hour, series.length - 1)] ?? 0;
      return [cell.lat, cell.lng, Math.max(0.05, Math.min(1, raw / ceil))];
    });
  }, [heatmap, metric, hour]);

  useEffect(() => {
    if (!visible) return;
    // @ts-expect-error leaflet.heat augments L at runtime.
    const layer = L.heatLayer(points, {
      radius: 28,
      blur: 22,
      max: 1.0,
      maxZoom: 12,
      minOpacity: 0.35,
      gradient: GRADIENT,
    });
    layer.addTo(map);
    return () => {
      map.removeLayer(layer);
    };
  }, [map, points, visible]);

  return null;
}
