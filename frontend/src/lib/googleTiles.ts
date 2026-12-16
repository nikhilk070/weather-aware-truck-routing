/**
 * Google road-map imagery for the planner, via the Google Map Tiles API.
 *
 * Used when `VITE_GOOGLE_MAPS_API_KEY` is set at build time; otherwise the map
 * keeps OpenStreetMap tiles.  The Map Tiles API is Google's supported way to
 * show its maps in a third-party renderer such as Leaflet, so the existing
 * routes, checkpoints and heatmap layers are drawn on top unchanged.
 *
 * This key is visible to the browser by design: restrict it in Google Cloud to
 * the Map Tiles API and to your site's address.
 */

const TILE_API = "https://tile.googleapis.com";

export const GOOGLE_TILES_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY ?? "").trim();

export interface TileSession {
  session: string;
  key: string;
}

export interface Bounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

/** Start a tile session (Google requires one before serving tiles). */
export async function createTileSession(
  key: string,
  hiDpi: boolean,
  fetcher: typeof fetch = fetch,
): Promise<TileSession> {
  const resp = await fetcher(`${TILE_API}/v1/createSession?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mapType: "roadmap",
      language: "en-US",
      region: "US",
      // On high-density screens, 512 px tiles drawn into 256 px stay sharp.
      ...(hiDpi ? { scale: "scaleFactor2x", highDpi: true } : {}),
    }),
  });
  if (!resp.ok) throw new Error(`Google Map Tiles session failed (${resp.status})`);
  const data: unknown = await resp.json();
  const session = (data as { session?: unknown } | null)?.session;
  if (typeof session !== "string" || !session) {
    throw new Error("Google Map Tiles returned no session");
  }
  return { session, key };
}

/** Leaflet URL template for the session's tiles. */
export function tileUrl({ session, key }: TileSession): string {
  return `${TILE_API}/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(
    session,
  )}&key=${encodeURIComponent(key)}`;
}

/** Google's required data-provider credit for the area on screen. */
export async function fetchCopyright(
  tiles: TileSession,
  zoom: number,
  b: Bounds,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const q = new URLSearchParams({
    session: tiles.session,
    key: tiles.key,
    zoom: String(Math.round(zoom)),
    north: b.north.toFixed(4),
    south: b.south.toFixed(4),
    east: b.east.toFixed(4),
    west: b.west.toFixed(4),
  });
  const resp = await fetcher(`${TILE_API}/tile/v1/viewport?${q}`, { signal });
  if (!resp.ok) throw new Error(`Google Map Tiles viewport failed (${resp.status})`);
  const data: unknown = await resp.json();
  const text = (data as { copyright?: unknown } | null)?.copyright;
  return typeof text === "string" ? text : "";
}

let shared: Promise<TileSession | null> | null = null;

/**
 * The page's tile session, created once.  Resolves to null (use
 * OpenStreetMap) when no key is configured or Google refuses the key.
 */
export function tileSession(): Promise<TileSession | null> {
  if (!GOOGLE_TILES_KEY) return Promise.resolve(null);
  shared ??= createTileSession(GOOGLE_TILES_KEY, window.devicePixelRatio > 1).catch(
    (err: unknown) => {
      console.warn("Google map unavailable, using OpenStreetMap instead:", err);
      return null;
    },
  );
  return shared;
}
