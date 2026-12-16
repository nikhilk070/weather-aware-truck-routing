/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  /** Browser key for Google map imagery (Map Tiles API); OpenStreetMap when unset. */
  readonly VITE_GOOGLE_MAPS_API_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// leaflet.heat ships no bundled types in some versions; keep a fallback shim.
declare module "leaflet.heat";
