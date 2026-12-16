import type L from "leaflet";
import { useEffect, useState, type ReactNode } from "react";
import { TileLayer, useMap } from "react-leaflet";
import {
  fetchCopyright,
  GOOGLE_TILES_KEY,
  tileSession,
  tileUrl,
  type TileSession,
} from "../lib/googleTiles";

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

interface Props {
  /** The map's attribution control, where Google's credit must appear. */
  attribution: L.Control.Attribution | null;
  /** What to draw when Google is not available (no key, or key refused). */
  fallback: ReactNode;
}

/** OpenStreetMap's public raster tiles. */
export function OsmTiles() {
  return (
    <TileLayer attribution={OSM_ATTRIBUTION} url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
  );
}

/**
 * The planner's base map: Google road map when a browser key is configured
 * and accepted, otherwise ``fallback``.  With a key, nothing is drawn for the
 * moment it takes to start a Google session, so the map never flashes between
 * the two; without one the fallback shows at once.
 */
export function BaseTiles({ attribution, fallback }: Props) {
  const [tiles, setTiles] = useState<TileSession | null | undefined>(
    GOOGLE_TILES_KEY ? undefined : null,
  );

  useEffect(() => {
    let live = true;
    void tileSession().then((session) => {
      if (live) setTiles(session);
    });
    return () => {
      live = false;
    };
  }, []);

  if (tiles === undefined) return null;
  if (tiles === null) return <>{fallback}</>;
  return (
    <>
      <TileLayer url={tileUrl(tiles)} attribution="Google Maps" />
      <GoogleCopyright tiles={tiles} control={attribution} />
    </>
  );
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Keeps Google's data-provider credit in step with the area on screen. */
function GoogleCopyright({
  tiles,
  control,
}: {
  tiles: TileSession;
  control: L.Control.Attribution | null;
}) {
  const map = useMap();

  useEffect(() => {
    if (!control) return;
    let shown = "";
    let request: AbortController | null = null;
    let timer = 0;

    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        request?.abort();
        request = new AbortController();
        const b = map.getBounds();
        try {
          const text = escapeHtml(
            await fetchCopyright(
              tiles,
              map.getZoom(),
              {
                north: clamp(b.getNorth(), -85, 85),
                south: clamp(b.getSouth(), -85, 85),
                east: clamp(b.getEast(), -180, 180),
                west: clamp(b.getWest(), -180, 180),
              },
              request.signal,
            ),
          );
          if (text === shown) return;
          if (shown) control.removeAttribution(shown);
          shown = text;
          if (shown) control.addAttribution(shown);
        } catch {
          // Cancelled by a newer move, or a brief network error: keep the last credit.
        }
      }, 250);
    };

    refresh();
    map.on("moveend", refresh);
    return () => {
      map.off("moveend", refresh);
      window.clearTimeout(timer);
      request?.abort();
      if (shown) control.removeAttribution(shown);
    };
  }, [map, tiles, control]);

  return null;
}
