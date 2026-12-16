import L from "leaflet";
import "leaflet.heat";
import { useEffect, useMemo, useRef } from "react";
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
  0.0: "#0f766e",
  0.25: "#eab308",
  0.5: "#ea580c",
  0.75: "#dc2626",
  1.0: "#7c3aed",
};

/** The slice of leaflet.heat's runtime API this component uses. */
interface HeatLayer extends L.Layer {
  setLatLngs(points: [number, number, number][]): HeatLayer;
}
type HeatLayerFactory = (
  points: [number, number, number][],
  options: Record<string, unknown>,
) => HeatLayer;

/**
 * Renders the weather heatmap via leaflet.heat. The full 0..48h cube is already
 * in memory, so changing the forecast hour or metric only re-points the one
 * existing layer: no network round-trip and no layer re-creation, which keeps
 * the slider smooth. (Re-creating the layer re-appended its canvas above the
 * route canvas, so the heat covered the routes after the first slider move;
 * features.css also pins the heat canvas beneath the vector layers.)
 */
export function HeatmapLayer({ heatmap, metric, hour, visible }: Props) {
  const map = useMap();
  const layerRef = useRef<HeatLayer | null>(null);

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

  // Latest points, read when the layer is (re)created.
  const pointsRef = useRef(points);
  pointsRef.current = points;
  // Points the live layer is currently drawing.
  const drawnRef = useRef<[number, number, number][] | null>(null);

  useEffect(() => {
    if (!visible) return;
    const heatLayer = (L as unknown as { heatLayer: HeatLayerFactory }).heatLayer;
    const layer = heatLayer(pointsRef.current, {
      radius: 28,
      blur: 22,
      max: 1.0,
      maxZoom: 7,
      minOpacity: 0.2,
      gradient: GRADIENT,
    });
    layer.addTo(map);
    layerRef.current = layer;
    drawnRef.current = pointsRef.current;
    return () => {
      // leaflet.heat redraws on the next animation frame; a frame still queued
      // when the layer leaves the map would run against a null map.
      const queued = (layer as unknown as { _frame?: number | null })._frame;
      if (queued) L.Util.cancelAnimFrame(queued);
      map.removeLayer(layer);
      layerRef.current = null;
    };
  }, [map, visible]);

  useEffect(() => {
    if (!layerRef.current || drawnRef.current === points) return;
    drawnRef.current = points;
    layerRef.current.setLatLngs(points);
  }, [points]);

  return null;
}
