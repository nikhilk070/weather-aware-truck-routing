import type { CSSProperties } from "react";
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

/** Floating panel over the map: heatmap toggle, metric, and 0–48h slider. */
export function HeatmapControls({
  heatmap,
  heatmapOn,
  onToggle,
  metric,
  onMetric,
  forecastHour,
  onForecastHour,
}: Props) {
  const horizon = heatmap.horizon_hours;
  const fill = horizon > 0 ? (forecastHour / horizon) * 100 : 0;

  return (
    <div className={`hmap${heatmapOn ? "" : " hmap--off"}`}>
      <div className="hmap__row">
        <div className="hmap__title-block">
          <span className="hmap__title">Weather heatmap</span>
          <span className="hmap__sub">
            {heatmapOn
              ? `Showing ${METRICS.find((m) => m.key === metric)?.label.toLowerCase()}`
              : "Layer hidden"}
          </span>
        </div>

        <div className="hmap__controls">
          <div className="segmented" role="group" aria-label="Heatmap metric">
            {METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                className={`segmented__btn${metric === m.key ? " is-active" : ""}`}
                onClick={() => onMetric(m.key)}
                disabled={!heatmapOn}
                aria-pressed={metric === m.key}
              >
                {m.label}
              </button>
            ))}
          </div>

          <label className="switch">
            <input
              type="checkbox"
              checked={heatmapOn}
              onChange={(e) => onToggle(e.target.checked)}
              aria-label="Toggle weather heatmap"
            />
            <span className="switch__track" aria-hidden>
              <span className="switch__thumb" />
            </span>
            <span className="switch__label">{heatmapOn ? "On" : "Off"}</span>
          </label>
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
          max={horizon}
          step={1}
          value={forecastHour}
          onChange={(e) => onForecastHour(Number(e.target.value))}
          disabled={!heatmapOn}
          aria-label="Forecast hour offset"
          style={{ "--fill": `${fill}%` } as CSSProperties}
        />
        <div className="hmap__ticks" aria-hidden>
          <span>Now</span>
          <span>+{Math.round(horizon / 2)}h</span>
          <span>+{horizon}h</span>
        </div>
      </div>
    </div>
  );
}
