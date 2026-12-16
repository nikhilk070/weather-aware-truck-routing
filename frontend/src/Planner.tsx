import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, fetchPlan } from "./api";
import {
  HeatmapControls,
  type HeatmapMetric,
} from "./components/HeatmapControls";
import { MapView } from "./components/MapView";
import { PrintSheet } from "./components/PrintSheet";
import { RouteDetail } from "./components/RouteDetail";
import { RouteList } from "./components/RouteList";
import { TripForm } from "./components/TripForm";
import {
  defaultTrip,
  loadRecents,
  pushRecent,
  shareUrl,
  syncUrl,
  toPlanRequest,
  type TripInput,
  type TripRequest,
} from "./lib/trip";
import type { Plan } from "./types";
import { cityName } from "./lib/place";

import { ArrowLeft, Check, CloudSun, Link2, Printer, Route as RouteIcon } from "lucide-react";
import { example } from "./example";

/** Give up on a plan request after this long (the backend retries upstream APIs). */
const PLAN_TIMEOUT_MS = 90_000;

interface PlannerProps {
  back: () => void;
  active: boolean;
  /** Trip decoded from a shared link; planned automatically on open. */
  initialTrip?: TripInput | null;
  /** Trip searched on the Command map; planned when it arrives. */
  requestedTrip?: TripRequest | null;
}

export default function Planner({
  back,
  active,
  initialTrip = null,
  requestedTrip = null,
}: PlannerProps) {
  const [trip, setTrip] = useState<TripInput>(() => initialTrip ?? defaultTrip());
  // The trip behind the plan on screen (the form may have been edited since).
  const [plannedTrip, setPlannedTrip] = useState<TripInput | null>(null);
  const [recents, setRecents] = useState<TripInput[]>(loadRecents);
  const [copied, setCopied] = useState(false);
  const [demo, setDemo] = useState(true);
  const [filter, setFilter] = useState("All");
  const [plan, setPlan] = useState<Plan | null>(example);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedRoute, setSelectedRoute] = useState<number | null>(0);
  const [heatmapOn, setHeatmapOn] = useState(true);
  const [metric, setMetric] = useState<HeatmapMetric>("risk");
  const [forecastHour, setForecastHour] = useState(0);
  const [query, setQuery] = useState("");
  const [fitRequest, setFitRequest] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const handlePlan = useCallback(async (t: TripInput) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let timedOut = false;
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, PLAN_TIMEOUT_MS);
    setLoading(true);
    setError(null);
    try {
      const result = await fetchPlan(toPlanRequest(t), controller.signal);
      if (!Array.isArray(result.routes) || !result.routes.length || !result.heatmap || !result.routes.some(r => r.index === result.recommended_index)) {
        throw new ApiError("No usable route was returned. Check the places and try again.", 422);
      }
      setPlan(result);
      setDemo(false);
      setPlannedTrip(t);
      setRecents(pushRecent(t));
      syncUrl(t);
      setFilter("All");
      setQuery("");
      setSelectedRoute(result.recommended_index);
      if (window.innerWidth <= 1150) document.querySelector(".stage")?.scrollIntoView({behavior:"smooth"});
      setForecastHour(0);
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        if (timedOut) setError("The planning service took too long to answer. Try again in a moment.");
        return;
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      window.clearTimeout(timeout);
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  }, []);

  const cancelPlan = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  }, []);

  // A shared trip link opens the planner and plans that trip once.
  const autoPlanned = useRef(false);
  useEffect(() => {
    if (!active || autoPlanned.current || !initialTrip) return;
    autoPlanned.current = true;
    void handlePlan(initialTrip);
  }, [active, initialTrip, handlePlan]);

  // A trip searched on the Command map: show it in the form and plan it.
  const plannedRequest = useRef<number | null>(null);
  useEffect(() => {
    if (!active || !requestedTrip || plannedRequest.current === requestedTrip.id)
      return;
    plannedRequest.current = requestedTrip.id;
    setTrip(requestedTrip.trip);
    void handlePlan(requestedTrip.trip);
  }, [active, requestedTrip, handlePlan]);

  // Stop any in-flight request when the planner unmounts. If that was the
  // shared-link plan, allow it to run again on a remount (React StrictMode
  // mounts, unmounts and remounts in development).
  useEffect(
    () => () => {
      if (!abortRef.current) return;
      abortRef.current.abort();
      abortRef.current = null;
      autoPlanned.current = false;
      plannedRequest.current = null;
    },
    [],
  );

  const patchTrip = useCallback(
    (patch: Partial<TripInput>) => setTrip((t) => ({ ...t, ...patch })),
    [],
  );

  const replanAt = useCallback(
    (departure: string) => {
      const next = { ...(plannedTrip ?? trip), departure };
      setTrip(next);
      void handlePlan(next);
    },
    [plannedTrip, trip, handlePlan],
  );

  /** Route card "Review": select it and move to its detail panel. */
  const reviewRoute = useCallback((index: number) => {
    setSelectedRoute(index);
    requestAnimationFrame(() => {
      const detail = document.querySelector<HTMLElement>(".detail");
      detail?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      detail?.focus({ preventScroll: true });
    });
  }, []);

  /** Route card "Edit": back to the trip form, ready to type. */
  const editTrip = useCallback(() => {
    const form = document.querySelector<HTMLElement>(".decision-card--trip");
    form?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    form?.querySelector("input")?.focus({ preventScroll: true });
  }, []);

  /** "View on map": fit the map to the selected route again. */
  const viewOnMap = useCallback(() => {
    setFitRequest((n) => n + 1);
    document
      .querySelector(".stage")
      ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, []);

  const copyShareLink = useCallback(async () => {
    if (!plannedTrip) return;
    const url = shareUrl(plannedTrip);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard can be blocked (permissions, insecure origin): let the user copy it.
      window.prompt("Copy this trip link", url);
    }
  }, [plannedTrip]);

  const selected = useMemo(
    () => plan?.routes.find((r) => r.index === selectedRoute) ?? null,
    [plan, selectedRoute],
  );
  const recommended = useMemo(
    () => plan?.routes.find((r) => r.is_recommended) ?? null,
    [plan],
  );
  const atRisk = useMemo(
    () =>
      plan
        ? [...plan.routes].sort(
            (a, b) =>
              b.summary.no_travel_miles +
              b.summary.severe_miles -
              (a.summary.no_travel_miles + a.summary.severe_miles),
          )[0]
        : null,
    [plan],
  );
  const now = new Date().toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const kpis =
    plan && recommended
      ? [
          {
            label: "Routes compared",
            value: String(plan.routes.length),
            // City names only: the tile is narrow; the full names are in the form.
            sub: `${cityName(plan.origin.label)} to ${cityName(plan.destination.label)}`,
            bars: plan.routes.map((r) => 1 - r.summary.average_risk / 4),
          },
          {
            label: "Severe miles · safest",
            value: recommended.summary.severe_miles.toFixed(0),
            sub: recommended.label,
            bars: plan.routes.map((r) =>
              Math.min(1, r.summary.severe_miles / 60 + 0.08),
            ),
          },
          {
            label: "Avg risk · safest",
            value: recommended.summary.average_risk.toFixed(2),
            sub: `Worst: ${recommended.summary.worst_risk}`,
            bars: plan.routes.map((r) => r.summary.average_risk / 2),
          },
          {
            label: "Forecast window",
            value: "48h",
            sub: `${selected?.checkpoints.length ?? 0} checkpoints`,
            bars: [0.3, 0.5, 0.4, 0.7, 0.6, 0.85],
          },
        ]
      : [
          {
            label: "Routes compared",
            value: "—",
            sub: "Plan a trip to compare",
            bars: [0.2, 0.35, 0.3],
          },
          {
            label: "Severe miles · safest",
            value: "—",
            sub: "Agent ranks safest first",
            bars: [0.15, 0.25, 0.2],
          },
          {
            label: "Avg risk · safest",
            value: "—",
            sub: "Wind · rain · snow · load",
            bars: [0.3, 0.45, 0.35],
          },
          {
            label: "Forecast window",
            value: "48h",
            sub: "Heatmap slider on the map",
            bars: [0.3, 0.5, 0.4, 0.7, 0.6, 0.85],
          },
        ];

  return (
    <div className="app">
      <div className="shell">
        <div className="main">
          <header className="topbar">
            <div className="topbar__title">
              <button className="btn btn--black" onClick={back}>
                <ArrowLeft size={15} /> Command
              </button>
              <h1>Route planner</h1>
              <span className="topbar__date">{now}</span>
              <span className="live-pill" role="status">
                <span
                  className={`live-dot${loading ? " is-busy" : ""}`}
                  aria-hidden
                />
                {loading
                  ? "Planning…"
                  : demo
                    ? "Sample forecast"
                    : "API forecast"}
              </span>
            </div>
            {!demo && plan && (
              <div className="topbar__tools">
                <button
                  type="button"
                  className="icon-btn"
                  onClick={copyShareLink}
                  title={copied ? "Link copied" : "Copy a link to this trip"}
                  aria-label={copied ? "Link copied" : "Copy a link to this trip"}
                >
                  {copied ? <Check size={16} /> : <Link2 size={16} />}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => window.print()}
                  title="Print the driver trip sheet"
                  aria-label="Print the driver trip sheet"
                >
                  <Printer size={16} />
                </button>
              </div>
            )}
            <label className="search">
              <svg viewBox="0 0 24 24" aria-hidden>
                <path
                  d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm4.5 10.5L20 20"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search routes, places"
                aria-label="Search routes"
              />
            </label>
          </header>

          <div className="content">
            <aside
              className="left-panel"
              aria-label="Trip planner and route decisions"
            >
              <div className="panel-head">
                <h2>
                  Routes{" "}
                  <span className="count-badge">
                    {plan ? plan.routes.length : 1}
                  </span>
                </h2>
                <RouteIcon size={18} />
              </div>
              <p className="panel-sub">
                {demo
                  ? "Sample trip · Fort Worth to Austin. Connect your planning API to calculate other trips."
                  : "Choose a route to see its weather checkpoints."}
              </p>
              <div className="filter-pills">
                {["All", "Safest", "At risk"].map((f) => (
                  <button
                    key={f}
                    className={`filter-pill ${filter === f ? "is-active" : ""}`}
                    onClick={() => {
                      setFilter(f);
                      setSelectedRoute(
                        (f === "At risk" ? atRisk : recommended)?.index ?? null,
                      );
                    }}
                  >
                    {f}
                  </button>
                ))}
                <button
                  className={`filter-pill ${heatmapOn ? "is-active" : ""}`}
                  onClick={() => setHeatmapOn((v) => !v)}
                >
                  <CloudSun size={13} /> Weather
                </button>
              </div>

              <TripForm
                trip={trip}
                onField={patchTrip}
                onSubmit={() => void handlePlan(trip)}
                loading={loading}
                recents={recents}
                onPickRecent={(t) => {
                  setTrip(t);
                  void handlePlan(t);
                }}
                onLocateError={setError}
              />
              {error && (
                <div className="alert alert--error" role="alert">
                  <span aria-hidden>!</span>
                  <span>{error}</span>
                </div>
              )}
              {plan && (
                <RouteList
                  plan={{
                    ...plan,
                    routes: plan.routes.filter(
                      (r) =>
                        filter === "All" ||
                        r.index ===
                          (filter === "Safest" ? recommended : atRisk)?.index,
                    ),
                  }}
                  selectedRoute={selectedRoute}
                  onSelect={(i) => {
                    setSelectedRoute(i);
                    if (window.innerWidth <= 1150) document.querySelector(".stage")?.scrollIntoView({behavior:"smooth"});
                  }}
                  onReview={reviewRoute}
                  onEdit={editTrip}
                  query={query}
                />
              )}
            </aside>

            <main className="stage" aria-label="Map">
              {active && <MapView
                plan={plan}
                selectedRoute={selectedRoute}
                heatmapOn={heatmapOn}
                metric={metric}
                forecastHour={forecastHour}
                loading={loading}
                demo={demo}
                fitRequest={fitRequest}
                onCancel={cancelPlan}
              />}
              {plan && atRisk && atRisk.summary.no_travel_miles > 0 && (
                <button
                  type="button"
                  className="map-alert"
                  onClick={() => setSelectedRoute(atRisk.index)}
                >
                  ! No-Travel miles on {atRisk.label} for this load
                </button>
              )}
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
              <div className="kpi-strip" aria-label="Key figures">
                {kpis.map((kpi) => (
                  <div className="kpi" key={kpi.label}>
                    <span className="kpi__label">{kpi.label}</span>
                    <strong className="kpi__value">{kpi.value}</strong>
                    <span className="kpi__sub" title={kpi.sub}>
                      {kpi.sub}
                    </span>
                    <span className="kpi__bars" aria-hidden>
                      {kpi.bars.map((h, i) => (
                        <i
                          key={i}
                          style={{
                            height: `${Math.max(12, Math.min(100, h * 100))}%`,
                          }}
                        />
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </main>

            <RouteDetail
              plan={plan}
              route={selected}
              demo={demo}
              loading={loading}
              onReplanAt={replanAt}
              onViewOnMap={viewOnMap}
            />
          </div>
        </div>
      </div>
      {!demo && plan && <PrintSheet plan={plan} />}
    </div>
  );
}
