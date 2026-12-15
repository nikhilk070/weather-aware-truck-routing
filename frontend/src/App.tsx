import { useCallback, useRef, useState } from "react";
import { ApiError, fetchPlan } from "./api";
import { HeatmapControls, type HeatmapMetric } from "./components/HeatmapControls";
import { MapView } from "./components/MapView";
import { RouteList } from "./components/RouteList";
import { TripForm } from "./components/TripForm";
import type { Plan, PlanRequest } from "./types";

export default function App() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // View state (independent of data fetching).
  const [selectedRoute, setSelectedRoute] = useState<number | null>(null);
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [metric, setMetric] = useState<HeatmapMetric>("risk");
  const [forecastHour, setForecastHour] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  const handlePlan = useCallback(async (req: PlanRequest) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const result = await fetchPlan(req, controller.signal);
      setPlan(result);
      setSelectedRoute(result.recommended_index);
      setForecastHour(0);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      const msg = err instanceof ApiError ? err.message : "Something went wrong.";
      setError(msg);
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, []);

  return (
    <div className="app">
      <header className="app__header">
        <div className="app__brand">
          <span className="app__logo" aria-hidden>
            ◆
          </span>
          <div>
            <h1>Weather-Aware Truck Routing</h1>
            <p>Pick the safest route by weather risk, load weight, and travel time.</p>
          </div>
        </div>
      </header>

      <div className="app__body">
        <aside className="sidebar">
          <TripForm onSubmit={handlePlan} loading={loading} />
          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}
          {plan && (
            <RouteList
              plan={plan}
              selectedRoute={selectedRoute}
              onSelect={setSelectedRoute}
            />
          )}
        </aside>

        <main className="stage">
          <MapView
            plan={plan}
            selectedRoute={selectedRoute}
            heatmapOn={heatmapOn}
            metric={metric}
            forecastHour={forecastHour}
            loading={loading}
          />
          {plan && (
            <HeatmapControls
              heatmap={plan.heatmap}
              heatmapOn={heatmapOn}
              onToggle={setHeatmapOn}
              metric={metric}
              onMetric={setMetric}
              forecastHour={forecastHour}
              onForecastHour={setForecastHour}
            />
          )}
        </main>
      </div>
    </div>
  );
}
