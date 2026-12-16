import L from "leaflet";
import texas from "../assets/texas.webp";
import { useEffect, useMemo, useState } from "react";
import {
  AttributionControl,
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  ImageOverlay,
  Tooltip,
  useMap,
  ZoomControl,
} from "react-leaflet";
import { buildColoredSegments } from "../lib/geometry";
import { formatClock, RISK_COLOR } from "../lib/risk";
import { shortPlace } from "../lib/place";
import type { Checkpoint, Plan } from "../types";
import { BaseTiles, OsmTiles } from "./BaseTiles";
import { HeatmapLayer } from "./HeatmapLayer";
import type { HeatmapMetric } from "./HeatmapControls";

interface Props {
  demo: boolean;
  plan: Plan | null;
  selectedRoute: number | null;
  heatmapOn: boolean;
  metric: HeatmapMetric;
  forecastHour: number;
  loading: boolean;
  /** Changes when the user asks to see the selected route again. */
  fitRequest?: number;
  /** Abort the in-flight plan request. */
  onCancel?: () => void;
}

const US_CENTER: [number, number] = [39.5, -98.35];

/** Imperatively fit the map to the active route (or whole plan) when it changes. */
function FitBounds({
  plan,
  selectedRoute,
  fitRequest,
}: {
  plan: Plan | null;
  selectedRoute: number | null;
  fitRequest?: number;
}) {
  const map = useMap();
  useEffect(() => {
    if (!plan) return;
    const route =
      plan.routes.find((r) => r.index === selectedRoute) ?? plan.routes[0];
    if (!route || route.geometry.length === 0) return;
    const bounds = L.latLngBounds(
      route.geometry.map(([lat, lng]) => [lat, lng]),
    );
    const fit = () => {
      // Hidden container (e.g. print media hides the app): nothing to fit, and
      // a 0x0 map would make the heat canvas redraw at zero size and throw.
      const el = map.getContainer();
      if (!el.clientWidth || !el.clientHeight) return;
      map.invalidateSize({animate:false});
      const narrow = window.innerWidth <= 640;
      map.fitBounds(bounds, {
      paddingTopLeft: [40, 95],
      paddingBottomRight: [40, narrow ? 350 : Math.min(272, map.getSize().y * 0.44)],
      animate: false,
      maxZoom:14,
    });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(map.getContainer());
    return () => observer.disconnect();
  }, [map, plan, selectedRoute, fitRequest]);
  return null;
}

/**
 * Leaflet centres a tooltip using its width when it opens. If Geist is still
 * loading then, the fallback font's width is used and the label ends up off
 * centre, so re-position open tooltips once web fonts finish loading.
 */
function RecenterTooltipsOnFontLoad() {
  const map = useMap();
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts) return;
    let live = true;
    const update = () => {
      if (live) map.eachLayer((layer) => layer.getTooltip()?.update());
    };
    void fonts.ready.then(update);
    fonts.addEventListener("loadingdone", update);
    return () => {
      live = false;
      fonts.removeEventListener("loadingdone", update);
    };
  }, [map]);
  return null;
}

function CheckpointPopup({ cp }: { cp: Checkpoint }) {
  const w = cp.weather;
  return (
    <Popup>
      <div className="cp-popup">
        <div className="cp-popup__head">
          <span
            className="cp-popup__risk"
            style={{ background: RISK_COLOR[cp.risk] }}
          >
            {cp.risk}
          </span>
          <span className="cp-popup__eta">{formatClock(cp.eta)}</span>
        </div>
        <div className="cp-popup__miles">
          {cp.cumulative_miles.toFixed(0)} mi from origin
        </div>
        {!w.available ? (
          <p className="cp-popup__nodata">
            Forecast unavailable for this time.
          </p>
        ) : (
          <ul className="cp-popup__wx">
            <li>
              <span>Wind</span>
              <b>{w.wind_mph.toFixed(0)} mph</b>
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
                <b>{w.temperature_f.toFixed(0)}°F</b>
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

/** The design's Texas basemap, behind the labelled sample trip when Google is unavailable. */
function SampleBasemap() {
  return (
    <ImageOverlay
      url={texas}
      bounds={[
        [
          L.CRS.EPSG3857.pointToLatLng(L.point(57 * 256, 102 * 256), 8)
            .lat,
          -99.84375,
        ],
        [
          L.CRS.EPSG3857.pointToLatLng(L.point(61 * 256, 107 * 256), 8)
            .lat,
          -94.21875,
        ],
      ]}
      attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · OpenFreeMap'
    />
  );
}

export function MapView({
  plan,
  selectedRoute,
  heatmapOn,
  metric,
  forecastHour,
  loading,
  demo,
  fitRequest,
  onCancel,
}: Props) {
  // Google's map credit is added to this control as the view moves.
  const [attribution, setAttribution] = useState<L.Control.Attribution | null>(null);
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
        zoom={5} zoomSnap={0.25}
        className="map"
        scrollWheelZoom
        preferCanvas
        attributionControl={false}
        zoomControl={false}
      >
        <AttributionControl ref={setAttribution} prefix={false} position="bottomright" />
        <ZoomControl position="bottomright" />
        {/* Google road map when available, for the sample and real plans alike;
            otherwise the design's Texas basemap (sample) or OpenStreetMap. */}
        <BaseTiles
          attribution={attribution}
          fallback={demo ? <SampleBasemap /> : <OsmTiles />}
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
              pathOptions={{
                color: "#9aa3ad",
                weight: 3,
                opacity: 0.8,
                dashArray: "2 7",
                lineCap: "round",
              }}
            />
          ))}

        {/* Selected route: black casing (Wayline route line) under risk segments. */}
        {selected && (
          <Polyline
            positions={selected.geometry}
            pathOptions={{
              color: "#111111",
              weight: 8,
              opacity: 0.92,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        )}
        {/* Selected route: true geometry split into risk-coloured segments. */}
        {coloredSegments.map((seg, i) => (
          <Polyline
            key={`sel-${i}`}
            positions={seg.positions}
            pathOptions={{
              color: seg.color,
              weight: 4.5,
              opacity: 0.97,
              lineCap: "round",
              lineJoin: "round",
            }}
          />
        ))}

        {/* Checkpoints for the selected route. */}
        {selected?.checkpoints.map((cp) => (
          <CircleMarker
            key={cp.index}
            center={[cp.lat, cp.lng]}
            radius={6.5}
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
              pathOptions={{
                color: "#ffffff",
                weight: 3,
                fillColor: "#111111",
                fillOpacity: 1,
              }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>
                {shortPlace(plan.origin.label)}
              </Tooltip>
            </CircleMarker>
            <CircleMarker
              center={[plan.destination.lat, plan.destination.lng]}
              radius={9}
              pathOptions={{
                color: "#ffffff",
                weight: 3,
                fillColor: "#f4530a",
                fillOpacity: 1,
              }}
            >
              <Tooltip permanent direction="top" offset={[0, -8]}>
                {shortPlace(plan.destination.label)}
              </Tooltip>
            </CircleMarker>
          </>
        )}

        <FitBounds
          plan={plan}
          selectedRoute={selectedRoute}
          fitRequest={fitRequest}
        />
        <RecenterTooltipsOnFontLoad />
      </MapContainer>

      {demo && (
        <div className="sample-warning">
          Illustrative routes & weather · Not for navigation
        </div>
      )}
      {!plan && !loading && (
        <div className="map-empty">
          <div className="map-empty__card">
            <svg className="map-empty__icon" viewBox="0 0 48 48" aria-hidden>
              <path
                d="M9 38c9 0 7.5-16 16-16h6"
                fill="none"
                stroke="#f4530a"
                strokeWidth="3.4"
                strokeLinecap="round"
                strokeDasharray="0.5 6"
              />
              <circle cx="9" cy="38" r="4.5" fill="#111111" />
              <path d="M31 15h6.4l3 5v6.5H31z" fill="#111111" />
              <rect
                x="26"
                y="19.5"
                width="5.5"
                height="7"
                rx="1"
                fill="#d8dce2"
              />
              <circle cx="32.5" cy="29.5" r="3.2" fill="#111111" />
              <circle cx="39" cy="29.5" r="3.2" fill="#111111" />
            </svg>
            <h3>No route planned yet</h3>
            <p>
              Set the origin, destination, departure, and load on the left.
              Weather is sampled along every route and the safest one is
              recommended.
            </p>
            <span className="map-empty__hint">
              Sample trip from Fort Worth to Austin
            </span>
          </div>
        </div>
      )}

      {loading && (
        <div className="map-loading" role="status">
          <div className="spinner" aria-hidden />
          <span>Routing and sampling weather along each route…</span>
          {onCancel && (
            <button type="button" className="btn btn--outline map-loading__cancel" onClick={onCancel}>
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}
