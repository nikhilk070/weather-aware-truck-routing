# Weather-Aware Truck Routing

[![CI](https://github.com/nikhilk070/weather-aware-truck-routing/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhilk070/weather-aware-truck-routing/actions/workflows/ci.yml)

Choose the safest truck route by weighing **weather risk**, **load weight**, and
**travel time**. The driver enters an origin, destination, departure time, and
load; the app generates alternative routes, samples the forecast at checkpoints
along each one (timed to the truck's estimated arrival), scores every checkpoint
against the risk rules, and recommends the safest route. A live map shows the
risk‑colored routes and checkpoints, plus a weather heatmap with a 0–48 hour
forecast slider.

> Built by **Nikhil Kumar** for the Spotter Full‑Stack assessment. **React + TypeScript** front end,
> **Django + DRF** back end. Prioritizes correctness and clarity.

The front end uses the **Wayline** dispatch design. The home page is the
*Route planner*, the real weather‑routing tool wired to the Django API. A
*Command* fleet dashboard (an interactive, clearly labelled demo) is one click
away. See
[Design credits & asset licensing](#design-credits--asset-licensing).

---

## Table of contents

- [Highlights](#highlights)
- [Architecture](#architecture)
- [Why these APIs (no keys required)](#why-these-apis-no-keys-required)
- [The risk & recommendation logic](#the-risk--recommendation-logic)
- [Running locally](#running-locally)
- [Testing](#testing)
- [API reference](#api-reference)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Design decisions & trade‑offs](#design-decisions--trade-offs)
- [Design credits & asset licensing](#design-credits--asset-licensing)
- [Walkthrough script (Loom)](#walkthrough-script-loom)

---

## Highlights

- **Correct, fully‑tested risk engine.** Every threshold and load rule from the
  brief is encoded in a pure, framework‑free module, pinned by unit tests at
  every boundary (100 backend tests in all).
- **Three distinct routes.** When the routing server returns fewer than three,
  the app finds detour routes and keeps only genuinely different, sensible
  ones (see the note below).
- **Timed weather sampling.** Weather at each checkpoint is read for the truck's
  *estimated arrival hour*, not "now".
- **Lexicographic recommendation** exactly as specified: fewest Severe miles →
  fewest High miles → lowest average risk → shortest travel time (with
  No‑Travel miles treated as strictly worse than Severe).
- **Smooth heatmap.** The entire 0–48 h forecast cube is sent once, so the slider
  is pure client‑side indexing — no refetch per hour.
- **Zero API keys.** Routing, geocoding, and weather all use key‑free public
  providers, so the app runs and deploys with no secrets to manage.

### Beyond the brief

These were added on top of the required scope (the brief says "correctness over
extra features", so the core above is complete and tested first):

- **Go/no‑go verdict** — a single Clear / Caution / Avoid / Do Not Travel call
  for the recommended route.
- **Departure‑time optimizer** — scans the next 24 h and tells the driver the
  safest time to leave; click any hour to re‑plan at that departure. One wide
  weather fetch powers the whole scan, scored in memory.
- **Risk‑vs‑distance timeline** — a per‑route chart of where the risk rises.
- **Place autocomplete** + **use my location** (reverse geocoding).
- **Shareable trip URLs** (bookmark/auto‑plan) and **recent trips**.
- **Printable/PDF trip sheet** for the cab.
- **Wayline UI.** A Command dashboard (review/approve/undo flow, map filters,
  zoom/pan, 22 s replay on **P**) plus the Route planner, built from the
  Wayline design. Details appear when needed (hover a truck, open the fleet
  summary, one decision card open at a time), and every floating panel uses
  one iOS‑style glass material ([`glass.css`](frontend/src/glass.css)) that
  falls back to solid white where blur is unsupported or reduced transparency
  is requested. Checked in the browser at 15 sizes from 320×568 phones to
  2560×1440, including landscape phones and a two‑column tablet layout. The
  palette and US units (mi, lb, °F) are fixed, matching the API.
- **Production‑ready:** GitHub Actions CI, Docker + docker‑compose, and
  interactive **OpenAPI/Swagger docs** at `/api/docs/`.

## Architecture

```
┌──────────────────────────┐        POST /api/plan/         ┌───────────────────────────────┐
│  React + TypeScript (Vite)│ ─────────────────────────────▶│  Django + DRF                  │
│                          │                                │                                │
│  • Trip form             │                                │  services/  (impure adapters)  │
│  • Leaflet map           │                                │    ├─ geocoding → Nominatim     │
│    – risk‑colored routes │                                │    ├─ routing   → OSRM          │
│    – checkpoint popups   │ ◀───────────────────────────── │    └─ weather   → Open‑Meteo    │
│  • Heatmap + 0–48h slider│       scored plan (JSON)        │  domain/   (pure logic)        │
│  • Route summary cards   │                                │    ├─ risk      (brief's rules) │
└──────────────────────────┘                                │    ├─ geo       (sampling)      │
                                                            │    └─ planner   (ETA, ranking)  │
                                                            └───────────────────────────────┘
```

The backend is split into a **pure domain layer** (`routing/domain/`) that holds
all the graded logic with no I/O, and a thin **service layer**
(`routing/services/`) that talks to the third‑party providers. This keeps the
risk and recommendation logic deterministic and unit‑testable, and makes any
provider swappable by editing a single adapter.

## Why these APIs (no keys required)

| Concern    | Provider                         | Why                                                                                   |
| ---------- | -------------------------------- | ------------------------------------------------------------------------------------- |
| Routing    | **OSRM** (public demo server)    | Returns alternative routes with full geometry + distance + duration; **no API key**.  |
| Geocoding  | **Nominatim** (OpenStreetMap)    | Free‑text → coordinates; **no API key**.                                               |
| Weather    | **Open‑Meteo**                   | Hourly wind/rain/snow, **native mph & inch units**, batched multi‑point calls; **no key**. |
| Map tiles  | **OpenStreetMap**                | Free raster tiles for Leaflet; **no key**.                                              |

Optionally, Google Maps Platform keys switch routing, place search and the map
imagery to Google (see [Optional: Google Maps](#optional-google-maps)).

Every provider URL is an environment variable (see `backend/.env.example`), so a
keyed provider (OpenRouteService, Mapbox, Tomorrow.io…) can be swapped in by
changing one adapter in `routing/services/` — no changes to the domain logic.

> **How the app gets three routes:** OSRM's public server often returns only
> one or two alternatives (in testing, 0 of 5 common trips got three). The
> brief asks for three, so `routing.py` fills the gap: it re‑routes the trip
> through a point beside it (at the midpoint, then wider, then at the thirds)
> and keeps a candidate only if it is
> - at most 60% longer than the primary in both distance and driving time,
> - does not double back on itself (a dead‑end spur to reach the point), and
> - shares less than 85% of its road with every route already chosen. OSRM's
>   own near‑copy alternatives are dropped by the same test.
>
> In testing, 7 of 8 common trips got three routes, adding about 1–2 s.
> Where only one sensible road exists (Seattle → Portland is essentially
> I‑5), the app shows fewer routes rather than inventing poor ones.

## The risk & recommendation logic

All of this lives in [`backend/routing/domain/risk.py`](backend/routing/domain/risk.py)
and [`planner.py`](backend/routing/domain/planner.py).

**1. Classify each condition** at a checkpoint (worst wins):

| Condition | Low      | Moderate  | High      | Severe    | No Travel |
| --------- | -------- | --------- | --------- | --------- | --------- |
| Wind      | <25 mph  | 25–34     | 35–44     | 45–54     | ≥55 mph   |
| Rain      | <0.10    | 0.10–0.25 | 0.25–0.50 | 0.50–1.00 | >1.00 in/hr |
| Snow      | <0.5     | 0.5–1.0   | 1.0–2.0   | 2.0–3.0   | >3.0 in/hr  |

**2. Apply load rules** (they elevate the *wind* risk):

- ≥55 mph → **No Travel** for any load
- 45–54 mph **+ >30,000 lb** → **No Travel**
- 35–44 mph **+ >40,000 lb** → **Severe**

**3. Combined checkpoint risk** = the worst of {adjusted wind, rain, snow}.

**4. Mileage accounting.** Each checkpoint "owns" the half‑interval of road on
either side of it, so the per‑checkpoint segments tile the whole route with no
gaps or overlap. Miles at each risk level are summed per route.

**5. Recommendation** picks the route with the smallest tuple, in order:

```
(No‑Travel miles, Severe miles, High miles, average risk, travel time)
```

This matches the brief's preference list. No‑Travel miles sit *above* Severe
because a route that is legally impassable for the load should never be
preferred over one that is merely severe; ties ultimately break on travel time.

**ETA.** Arrival time at a checkpoint is interpolated proportionally to distance
travelled along the route, then the forecast hour nearest that ETA is used.

## Running locally

### Option A · Docker (one command)

```bash
docker compose up --build
# Frontend → http://localhost:8080   |   API → http://localhost:8000
```

### Option B · Native

**Prerequisites:** Python 3.11–3.13 and Node 18+. Internet access (the app calls
public weather/routing services).

### 1 · Backend (Django API)

```bash
cd backend
python -m venv .venv
# Windows:        .venv\Scripts\activate
# macOS / Linux:  source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate         # sets up Django's default tables (no app data)
python manage.py runserver       # http://localhost:8000
```

Check it: <http://localhost:8000/api/health/> → `{"status": "ok"}`.

Configuration is optional — every setting has a working default. To override,
copy `backend/.env.example` to `backend/.env`.

#### Optional: Google Maps

With no keys, the app uses the free OpenStreetMap services. Two optional keys
switch it to Google Maps Platform; each works on its own:

| Key | Where | Google APIs to enable | What changes |
| --- | ----- | --------------------- | ------------ |
| `GOOGLE_MAPS_API_KEY` (server key) | `backend/.env` | Routes API, Geocoding API, Places API (New) | Routes come from Google (up to 3 real alternatives); place search and autocomplete use Google. |
| `VITE_GOOGLE_MAPS_API_KEY` (browser key) | `frontend/.env.local` | Map Tiles API | The planner's map shows Google's road map. Routes, checkpoints and the heatmap draw on top unchanged. |

- Keep the server key on the server only. The browser key is visible in the
  page by design, so restrict it in Google Cloud to the Map Tiles API and to
  your site's address.
- `.env` files are git‑ignored; never commit keys.
- Restart `runserver` and `npm run dev` (or rebuild) after setting a key.
- `GET /api/health/` reports which providers the backend is using (never the key).
- If Google refuses a key, nothing breaks: the map falls back to OpenStreetMap,
  and a Google service that fails (for example the Routes API not enabled for
  the key) is answered by OSRM or Nominatim instead and skipped for 5 minutes.
  The backend log names the failing API, and `/api/health/` shows the stand-in.
- Weather always comes from Open‑Meteo; Google has no hourly forecast
  equivalent in this setup.

### 2 · Frontend (React SPA)

```bash
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

The dev server defaults to the backend at `http://localhost:8000`. To point
elsewhere, set `VITE_API_BASE` (see `frontend/.env.example`). The backend's
`CORS_ALLOWED_ORIGINS` must include the origin the UI is served from (it
allows `localhost:5173` and `127.0.0.1:5173` by default).

| URL | What it shows |
| --- | --- |
| <http://localhost:5173/> | **Route planner** (the home page). Opens on an illustrative sample trip, labelled *Sample forecast*. |
| `/?o=…&d=…&t=…&w=…&s=…#planner` | A shared trip link: opens the planner and plans that trip. |
| <http://localhost:5173/#command> | **Command**, the fleet dashboard demo (also via the planner's *Command* button). Press **P** (or *Demo · Replay 22s*) for the replay; nothing auto‑plays. |
| `/#replay` | Starts the Command replay directly. |

In the planner, enter a trip (e.g. *Denver, CO → Salt Lake City, UT*) and
select **Find safest route**. The API result replaces the sample (*API
forecast*), and adds the go/no‑go verdict, the risk‑along‑route chart, the
best‑time‑to‑leave optimizer, and share/print buttons.

Command is a local simulation: fleet data, approvals, driver messages and the
*Ask Wayline* answers are demo state, and nothing is sent anywhere. Every
routing and weather figure in the planner comes from the API, apart from the
labelled sample trip.

## Testing

The graded logic — risk classification, load rules, checkpoint sampling, ETA,
and recommendation — is covered by unit tests. The routing adapter's
three‑route logic and the API's validation and error responses are tested with
the providers faked, so the suite runs offline:

```bash
cd backend
pytest -q           # 107 tests
```

Front‑end unit tests (Vitest) cover the trip/share‑URL logic, place names,
verdict rules (mirroring the backend), the API client's error handling and
route colouring. Component tests (Testing Library) cover the route cards, the
map's "Where to?" search and the Command screen's decision and replay rules:

```bash
cd frontend
npm test            # 61 tests
```

### Code quality checks

CI runs all of these on every push; each also runs locally:

| | Backend (`backend/`) | Frontend (`frontend/`) |
| --- | --- | --- |
| Lint | `ruff check .` | `npm run lint` (ESLint: TypeScript + React hooks rules) |
| Formatting | `ruff format --check .` | `npm run format:check` (Prettier) |
| Types | — | `npm run typecheck` (strict TypeScript) |
| Tests | `pytest -q` | `npm test` |

Install the backend's test and lint tools with
`pip install -r requirements-dev.txt`.

## API reference

### `POST /api/plan/`

**Request**

```json
{
  "origin": "Denver, CO",
  "destination": "Salt Lake City, UT",
  "departure": "2026-12-17T08:00:00Z",
  "load_lb": 42000,
  "sample_interval_miles": 25,
  "heatmap_hours": 48
}
```

| Field                   | Type   | Notes                                   |
| ----------------------- | ------ | --------------------------------------- |
| `origin`, `destination` | string | Free‑text place or address              |
| `departure`             | string | ISO‑8601; naïve times assumed UTC       |
| `load_lb`               | number | 0–200,000                               |
| `sample_interval_miles` | enum   | `10`, `25`, or `50` (default `25`)      |
| `heatmap_hours`         | number | 1–48 (default `48`)                     |

**Response** (abridged)

```jsonc
{
  "origin": { "label": "...", "lat": 39.73, "lng": -104.99 },
  "destination": { "label": "...", "lat": 40.76, "lng": -111.89 },
  "recommended_index": 1,
  "routes": [
    {
      "index": 0,
      "label": "Primary",
      "is_recommended": false,
      "distance_miles": 519.0,
      "duration_seconds": 32400,
      "geometry": [[39.73, -104.99], ...],         // [lat, lng] for Leaflet
      "summary": {
        "severe_miles": 0.0, "high_miles": 0.0,
        "average_risk": 0.10, "worst_risk": "Moderate",
        "travel_time_hours": 9.0
      },
      "checkpoints": [
        {
          "lat": 39.9, "lng": -105.4, "cumulative_miles": 25.0,
          "eta": "2026-12-17T08:28:00Z",
          "risk": "Low", "risk_driver": "wind",
          "weather": { "wind_mph": 9.3, "rain_in_per_hr": 0.0, "snow_in_per_hr": 0.0 },
          "breakdown": { "wind": "Low", "rain": "Low", "snow": "Low", "wind_load_adjusted": false }
        }
      ]
    }
  ],
  "heatmap": {
    "base_time": "2026-12-17T08:00:00Z",
    "horizon_hours": 48,
    "cells": [{ "lat": 39.9, "lng": -105.4, "risk_scores": [0, 0, 1, ...], "wind_mph": [...], "precip_in": [...] }]
  }
}
```

The response also includes, for the recommended route, a `departure_optimizer`
(`{ base_departure, best_offset_hours, options: [{ offset_hours, departure,
severe_miles, high_miles, average_risk, verdict, … }] }`), and each route
summary carries a `verdict` (`Clear` / `Caution` / `Avoid` / `Do Not Travel`).

`departure` must be inside the weather forecast's range: from 2 days ago up
to 10 days ahead (Open‑Meteo forecasts 16 days; the plan also needs the drive,
the 24 h best‑time scan and the 48 h heatmap).

Errors:

| Status | Body | When |
| ------ | ---- | ---- |
| `400`  | DRF field errors, e.g. `{"departure": ["Must be within…"]}` | invalid input |
| `400`  | `{"error": "location_not_found", "detail": "No place called …"}` | origin or destination not found |
| `502`  | `{"error": "upstream_unavailable", "detail": "The routing, map or weather service is not responding…"}` | a provider failed (details are logged, never returned) |
| `503`  | `{"error": "rate_limited", "detail": "The free weather or map service has reached its hourly limit…"}` + `Retry-After: 300` | a provider's free quota is used up |

### `GET /api/geocode/?q=<text>`

Place autocomplete suggestions → `{ "results": [{ "label", "lat", "lng" }] }`.
Fails soft to an empty list (autocomplete is non‑critical).

### `GET /api/reverse/?lat=<n>&lng=<n>`

Reverse‑geocode coordinates to a place (for "use my location").

### `GET /api/docs/`

Interactive Swagger UI (OpenAPI schema at `/api/schema/`).

### `GET /api/health/`

Liveness probe → `{"status": "ok"}`.

## Deployment

A one‑file **Render Blueprint** ([`render.yaml`](render.yaml)) provisions both
tiers on the free plan:

1. Push this repo to GitHub.
2. Render → **New → Blueprint** → select the repo.
3. After the first deploy, set the two cross‑service URLs (Render shows each
   service's URL once created):
   - API service → `CORS_ALLOWED_ORIGINS` = the SPA's `https://…onrender.com`
   - Web service → `VITE_API_BASE` = the API's `https://…onrender.com`, then
     redeploy the web service.

**Vercel (how the live demo runs):** two Vercel projects from this repo, one
with root directory `backend` (Django) and one with `frontend` (Vite).

- **Backend** needs no settings: Vercel sets `VERCEL=1`, so Django starts in
  production mode (no `DEBUG`, a random secret key unless
  `DJANGO_SECRET_KEY` is set), accepts `*.vercel.app` hosts, and allows this
  project's Vercel frontends (`https://weather-aware-truck-routing*.vercel.app`)
  through CORS. Override with `DJANGO_ALLOWED_HOSTS` or
  `CORS_ALLOWED_ORIGIN_REGEXES` for other names.
- **Frontend**: set `VITE_API_BASE` to the backend's Vercel URL. For the Google
  map, set `VITE_GOOGLE_MAPS_API_KEY` and add the frontend's
  `https://…vercel.app/*` address to the key's website restrictions.

**Deploy anywhere else:**

- **Backend** — any WSGI host. `pip install -r requirements.txt`,
  `python manage.py collectstatic --noinput`, run
  `gunicorn truckrouting.wsgi`. Set `DJANGO_DEBUG=False`, a real
  `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, and `CORS_ALLOWED_ORIGINS`.
- **Frontend** — any static host (Vercel, Netlify, Cloudflare Pages). Build with
  `npm run build`, publish `frontend/dist`, and set `VITE_API_BASE` to the API
  URL.

## Project structure

```
.
├── backend/
│   ├── routing/
│   │   ├── domain/            # pure, tested logic (no I/O)
│   │   │   ├── risk.py        #   condition tables + load rules
│   │   │   ├── geo.py         #   haversine + checkpoint sampling
│   │   │   ├── planner.py     #   ETA, summaries, recommendation
│   │   │   ├── optimizer.py   #   best departure-time scan (pure, tested)
│   │   │   └── models.py      #   immutable value objects
│   │   ├── services/          # third‑party adapters (impure)
│   │   │   ├── geocoding.py   #   Nominatim, or Google Geocoding + Places
│   │   │   ├── routing.py     #   OSRM, or Google Routes; detours to reach 3 routes
│   │   │   ├── google.py      #   Google key, headers, polyline decoding
│   │   │   ├── weather.py     #   Open‑Meteo
│   │   │   ├── http.py        #   pooled session, retries, TTL cache
│   │   │   └── planner_service.py  # orchestration
│   │   ├── serializers.py     # request validation + response shaping
│   │   ├── views.py           # /api/plan/, /api/health/
│   │   └── tests/             # 107 tests (domain, adapters, Google, API, quotas, deploy)
│   ├── truckrouting/          # Django project (settings, urls, wsgi)
│   ├── requirements.txt       # what the app needs to run
│   └── requirements-dev.txt   # + pytest and Ruff
├── frontend/
│   ├── THIRD-PARTY.txt        # design, imagery, map and software credits
│   └── src/
│       ├── App.tsx            # shell: switches between the planner and Command
│       ├── command/           # Command dashboard
│       │   ├── Command.tsx    #   screen layout, popups, toast
│       │   ├── useCommandState.ts  # decisions, replay, popups (survives the planner)
│       │   ├── Sidebar.tsx  TopBar.tsx  PanelContent.tsx  Map.tsx  Decisions.tsx  Truck.tsx
│       │   └── TripSearch.tsx #   the map's "Where to?" trip search
│       ├── Planner.tsx        # route planner: trip state, API calls, sharing
│       ├── components/        # TripForm, MapView, BaseTiles, RouteList, RouteDetail, Heatmap…
│       ├── lib/               # risk palette + verdicts, geometry, trip URLs, places, Google tiles
│       ├── example.ts         # labelled offline sample plan
│       ├── assets/            # Wayline reference imagery and basemaps
│       ├── api.ts  types.ts   # typed API client + wire types
│       └── *.test.ts          # Vitest unit tests
├── .github/workflows/ci.yml   # lint, format, tests and build on every push
├── docker-compose.yml         # full stack: docker compose up --build
├── render.yaml                # one‑click deploy (both tiers)
└── README.md
```

## Design decisions & trade‑offs

- **Pure domain vs. service layer.** The brief weights logic correctness at 40%,
  so the rules live in dependency‑free modules that are trivial to test and read.
  I/O is quarantined in adapters.
- **Heatmap corridor sampled along the road.** Heatmap points sit every 10
  miles along every route (wider on very long trips, capped at 120 points),
  independent of the 10/25/50‑mile checkpoint interval, so even a 50‑mile
  sampling gets a continuous band rather than scattered dots.
- **Send the whole forecast cube.** The heatmap ships every cell's full 0–48 h
  series (up to 120 cells × 49 h). It's a modest payload and makes the slider
  instant — no loading spinner between hours. If corridors grew much larger I'd
  stream tiles or downsample server‑side.
- **Proportional ETA.** Interpolating arrival time by distance assumes a roughly
  constant effective speed. It's accurate enough for hour‑granularity weather and
  avoids depending on per‑step durations that not every routing backend exposes.
- **Free weather quota.** Open‑Meteo's free tier allows 5,000 location
  look‑ups an hour, and one plan uses about 200 (checkpoints, the best‑time
  scan and up to 120 heatmap points). Hourly series are cached for 15 minutes,
  so re‑planning a trip costs nothing extra. When a quota is used up the API
  answers at once with `503 rate_limited` and a "try again in a few minutes"
  message, instead of waiting out the provider's retry‑after (up to an hour).
- **Batched weather calls.** Open‑Meteo accepts comma‑separated coordinates, so a
  whole route's checkpoints are one request; a small TTL cache avoids re‑hitting
  the free services during a session.
- **No‑Travel above Severe in ranking.** A refinement of the brief: a route that
  is impassable for the load must never outrank a merely severe one.
- **Where I'd go next** (deliberately out of scope per "correctness over extra
  features"): per‑checkpoint weather confidence, avoid‑area routing to route
  *around* No‑Travel segments, and persisted trip history.

## Design credits & asset licensing

The UI reproduces the **Wayline** design by Ilias Miah / Be Confidency
(<https://beconfidency.agency/works/wayline>). The truck photo, the two avatar
images, the Dallas/Texas basemap renders and the Wayline name and mark come
from that public case study. **No commercial licence for them is included:**
the original designer keeps the rights. Get permission, or replace those assets
and the branding, before any commercial or public release. Map data is ©
OpenStreetMap contributors (ODbL). Full credits are in
[`frontend/THIRD-PARTY.txt`](frontend/THIRD-PARTY.txt).

## Walkthrough script (Loom)

A 5–10 minute suggested flow:

1. **Problem & inputs (1 min).** Plan *Denver, CO → Salt Lake City, UT*, a winter
   departure, 42,000 lb. Show the three summary cards and the recommended badge.
2. **The map (2 min).** Point out the risk‑colored recommended route, click a few
   checkpoints to show ETA + wind/rain/snow and *why* each risk level was
   assigned ("driven by wind · elevated by load"). Switch routes via the cards.
3. **The heatmap (2 min).** Toggle it on, drag the 0–48 h slider to show the
   weather field evolving, and flip between Risk / Wind / Precip metrics.
4. **The logic (2 min).** Open `risk.py` and `planner.py`; show the condition
   tables, the load rules, and the recommendation tuple. Run `pytest -q`.
5. **Architecture & wrap (1 min).** Pure‑domain vs. service split, key‑free
   providers, one‑file Render deploy.
```
