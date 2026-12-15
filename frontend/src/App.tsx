import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, fetchPlan } from "./api";
import { DepartureOptimizer } from "./components/DepartureOptimizer";
import { HeatmapControls, type HeatmapMetric } from "./components/HeatmapControls";
import { MapView } from "./components/MapView";
import { PrintSheet } from "./components/PrintSheet";
import { RouteList } from "./components/RouteList";
import { TopBar } from "./components/TopBar";
import { TripForm } from "./components/TripForm";
import { VerdictBanner } from "./components/VerdictBanner";
import {
  loadRecents,
  pushRecent,
  syncUrl,
  tripFromQuery,
  type TripInput,
} from "./lib/trip";
import type { Plan } from "./types";

function defaultTrip(): TripInput {
  const d = new Date();
  d.setHours(d.getHours() + 2, 0, 0, 0);
  return {
    origin: "Denver, CO",
    destination: "Salt Lake City, UT",
    departure: d.toISOString(),
    load_lb: 42000,
    sample_interval_miles: 25,
  };
}

export default function App() {
  const [trip, setTrip] = useState<TripInput>(() => tripFromQuery(window.location.search) ?? defaultTrip());
  const [plan, setPlan] = useState<Plan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recents, setRecents] = useState<TripInput[]>(() => loadRecents());

  const [selectedRoute, setSelectedRoute] = useState<number | null>(null);
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [metric, setMetric] = useState<HeatmapMetric>("risk");
  const [forecastHour, setForecastHour] = useState(0);

  const abortRef = useRef<AbortController | null>(null);

  const runPlan = useCallback(async (t: TripInput) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    syncUrl(t);
    try {
      const result = await fetchPlan({ ...t, heatmap_hours: 48 }, controller.signal);
      setPlan(result);
      setSelectedRoute(result.recommended_index);
      setForecastHour(0);
      setRecents(pushRecent(t));
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
      setPlan(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-plan once if the page was opened via a shared trip URL.
  const didAutoPlan = useRef(false);
  useEffect(() => {
    if (didAutoPlan.current) return;
    didAutoPlan.current = true;
    if (tripFromQuery(window.location.search)) void runPlan(trip);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchTrip = (patch: Partial<TripInput>) => setTrip((t) => ({ ...t, ...patch }));

  const chooseDeparture = (departureIso: string) => {
    const next = { ...trip, departure: departureIso };
    setTrip(next);
    void runPlan(next);
  };

  const pickRecent = (t: TripInput) => {
    setTrip(t);
    void runPlan(t);
  };

  const recommended = plan ? plan.routes[plan.recommended_index] : null;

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
        <TopBar />
      </header>

      <div className="app__body">
        <aside className="sidebar">
          <TripForm
            trip={trip}
            onField={patchTrip}
            onSubmit={() => void runPlan(trip)}
            loading={loading}
            recents={recents}
            onPickRecent={pickRecent}
          />
          {error && (
            <div className="alert alert--error" role="alert">
              {error}
            </div>
          )}
          {recommended && <VerdictBanner route={recommended} />}
          {plan?.departure_optimizer && (
            <DepartureOptimizer data={plan.departure_optimizer} onChoose={chooseDeparture} />
          )}
          {plan && (
            <>
              <RouteList plan={plan} selectedRoute={selectedRoute} onSelect={setSelectedRoute} />
              <button className="btn btn--ghost" onClick={() => window.print()}>
                🖨 Print trip sheet
              </button>
            </>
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

      {plan && <PrintSheet plan={plan} />}
    </div>
  );
}
