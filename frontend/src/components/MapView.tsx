import L from "leaflet";
import { useEffect, useMemo } from "react";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import { buildColoredSegments } from "../lib/geometry";
import { formatClock } from "../lib/format";
import { RISK_COLOR } from "../lib/risk";
import { useUnits } from "../lib/units";
import type { Checkpoint, Plan } from "../types";
import { HeatmapLayer } from "./HeatmapLayer";
import type { HeatmapMetric } from "./HeatmapControls";

interface Props {
  plan: Plan | null;
  selectedRoute: number | null;
  heatmapOn: boolean;
  metric: HeatmapMetric;
  forecastHour: number;
  loading: boolean;
}

const US_CENTER: [number, number] = [39.5, -98.35];

/** Imperatively fit the map to the active route (or whole plan) when it changes. */
function FitBounds({ plan, selectedRoute }: { plan: Plan | null; selectedRoute: number | null }) {
  const map = useMap();
  useEffect(() => {
    if (!plan) return;
    const route =
      plan.routes.find((r) => r.index === selectedRoute) ?? plan.routes[0];
    if (!route || route.geometry.length === 0) return;
    const bounds = L.latLngBounds(route.geometry.map(([lat, lng]) => [lat, lng]));
    map.fitBounds(bounds, { padding: [60, 60], animate: true });
  }, [map, plan, selectedRoute]);
  return null;
}

function CheckpointPopup({ cp }: { cp: Checkpoint }) {
  const w = cp.weather;
  const units = useUnits();
  return (
    <Popup>
      <div className="cp-popup">
        <div className="cp-popup__head">
          <span className="cp-popup__risk" style={{ background: RISK_COLOR[cp.risk] }}>
            {cp.risk}
          </span>
          <span className="cp-popup__eta">{formatClock(cp.eta)}</span>
        </div>
        <div className="cp-popup__miles">{units.distanceStr(cp.cumulative_miles)} from origin</div>
        {!w.available ? (
          <p className="cp-popup__nodata">Forecast unavailable for this time.</p>
        ) : (
          <ul className="cp-popup__wx">
            <li>
              <span>Wind</span>
              <b>{units.speedStr(w.wind_mph)}</b>
            </li>
            <li>
              <span>Rain</span>
              <b>{w.rain_in_per_hr.toFixed(2)} in/hr</b>
            </li>
            <li>
              <span>Snow</span>
              <b>{w.snow_in_per_hr.toFixed(2)} in/hr</b>
            </li>
            {w.temperature_f !== null && (
              <li>
                <span>Temp</span>
                <b>{units.tempStr(w.temperature_f)}</b>
              </li>
            )}
          </ul>
        )}
        <div className="cp-popup__driver">
          Driven by <b>{cp.risk_driver}</b>
          {cp.breakdown.wind_load_adjusted && " · elevated by load"}
        </div>
      </div>
    </Popup>
  );
}

export function MapView({
  plan,
  selectedRoute,
  heatmapOn,
  metric,
  forecastHour,
  loading,
}: Props) {
  const selected = useMemo(
    () => plan?.routes.find((r) => r.index === selectedRoute) ?? null,
    [plan, selectedRoute],
  );

  const coloredSegments = useMemo(
    () => (selected ? buildColoredSegments(selected) : []),
    [selected],
  );

  return (
    <div className="map-wrap">
      <MapContainer
        center={US_CENTER}
        zoom={5}
        className="map"
        scrollWheelZoom
        preferCanvas
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {plan && heatmapOn && (
          <HeatmapLayer
            heatmap={plan.heatmap}
            metric={metric}
            hour={forecastHour}
            visible={heatmapOn}
          />
        )}

        {/* Non-selected routes: faint grey for context. */}
        {plan?.routes
          .filter((r) => r.index !== selectedRoute)
          .map((r) => (
            <Polyline
              key={`bg-${r.index}`}
              positions={r.geometry}
              pathOptions={{ color: "#8a94a6", weight: 3, opacity: 0.45, dashArray: "4 6" }}
            />
          ))}

        {/* Selected route: true geometry split into risk-coloured segments. */}
        {coloredSegments.map((seg, i) => (
          <Polyline
            key={`sel-${i}`}
            positions={seg.positions}
            pathOptions={{ color: seg.color, weight: 6, opacity: 0.95 }}
          />
        ))}

        {/* Checkpoints for the selected route. */}
        {selected?.checkpoints.map((cp) => (
          <CircleMarker
            key={cp.index}
            center={[cp.lat, cp.lng]}
            radius={6}
            pathOptions={{
              color: "#ffffff",
              weight: 2,
              fillColor: RISK_COLOR[cp.risk],
              fillOpacity: 1,
            }}
          >
            <CheckpointPopup cp={cp} />
          </CircleMarker>
        ))}

        {/* Origin & destination. */}
        {plan && (
          <>
            <CircleMarker
              center={[plan.origin.lat, plan.origin.lng]}
              radius={9}
              pathOptions={{ color: "#0b132b", weight: 3, fillColor: "#3a86ff", fillOpacity: 1 }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>
                Origin
              </Tooltip>
            </CircleMarker>
            <CircleMarker
              center={[plan.destination.lat, plan.destination.lng]}
              radius={9}
              pathOptions={{ color: "#0b132b", weight: 3, fillColor: "#0b132b", fillOpacity: 1 }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>
                Destination
              </Tooltip>
            </CircleMarker>
          </>
        )}

        <FitBounds plan={plan} selectedRoute={selectedRoute} />
      </MapContainer>

      {!plan && !loading && (
        <div className="map-empty">
          <div>
            <h3>Plan a trip to see routes</h3>
            <p>
              Enter an origin, destination, departure time, and load weight. We’ll sample the
              weather along each route and recommend the safest one.
            </p>
          </div>
        </div>
      )}

      {loading && (
        <div className="map-loading">
          <div className="spinner" aria-hidden />
          <span>Routing & sampling weather…</span>
        </div>
      )}
    </div>
  );
}
