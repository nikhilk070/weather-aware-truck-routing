/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// leaflet.heat ships no bundled types in some versions; keep a fallback shim.
declare module "leaflet.heat";
