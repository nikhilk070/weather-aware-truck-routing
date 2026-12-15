import type { Heatmap } from "../types";

export type HeatmapMetric = "risk" | "wind" | "precip";

interface Props {
  heatmap: Heatmap;
  heatmapOn: boolean;
  onToggle: (on: boolean) => void;
  metric: HeatmapMetric;
  onMetric: (m: HeatmapMetric) => void;
  forecastHour: number;
  onForecastHour: (h: number) => void;
}

const METRICS: { key: HeatmapMetric; label: string }[] = [
  { key: "risk", label: "Risk" },
  { key: "wind", label: "Wind" },
  { key: "precip", label: "Precip" },
];

function forecastLabel(baseTime: string, hour: number): string {
  const t = new Date(new Date(baseTime).getTime() + hour * 3600_000);
  return t.toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Floating glass panel over the map: heatmap toggle, metric, and 0–48h slider. */
export function HeatmapControls({
  heatmap,
  heatmapOn,
  onToggle,
  metric,
  onMetric,
  forecastHour,
  onForecastHour,
}: Props) {
  return (
    <div className="hmap">
      <div className="hmap__row">
        <label className="switch">
          <input
            type="checkbox"
            checked={heatmapOn}
            onChange={(e) => onToggle(e.target.checked)}
          />
          <span>Weather heatmap</span>
        </label>

        <div className="segmented" role="group" aria-label="Heatmap metric">
          {METRICS.map((m) => (
            <button
              key={m.key}
              className={`segmented__btn${metric === m.key ? " is-active" : ""}`}
              onClick={() => onMetric(m.key)}
              disabled={!heatmapOn}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <div className="hmap__slider">
        <div className="hmap__slider-head">
          <span>Forecast</span>
          <strong>
            +{forecastHour}h · {forecastLabel(heatmap.base_time, forecastHour)}
          </strong>
        </div>
        <input
          type="range"
          min={0}
          max={heatmap.horizon_hours}
          step={1}
          value={forecastHour}
          onChange={(e) => onForecastHour(Number(e.target.value))}
          disabled={!heatmapOn}
          aria-label="Forecast hour offset"
        />
        <div className="hmap__ticks">
          <span>Now</span>
          <span>+24h</span>
          <span>+48h</span>
        </div>
      </div>
    </div>
  );
}
