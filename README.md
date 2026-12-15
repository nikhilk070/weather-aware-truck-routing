# Weather-Aware Truck Routing

[![CI](https://github.com/nikhilk070/weather-aware-truck-routing/actions/workflows/ci.yml/badge.svg)](https://github.com/nikhilk070/weather-aware-truck-routing/actions/workflows/ci.yml)

Choose the safest truck route by weighing **weather risk**, **load weight**, and
**travel time**. The driver enters an origin, destination, departure time, and
load; the app generates alternative routes, samples the forecast at checkpoints
along each one (timed to the truck's estimated arrival), scores every checkpoint
against the risk rules, and recommends the safest route. A live map shows the
risk‑colored routes and checkpoints, plus a weather heatmap with a 0–48 hour
forecast slider.

> Built for the Spotter Full‑Stack assessment. **React + TypeScript** front end,
> **Django + DRF** back end. Prioritizes correctness and clarity.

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
- [Walkthrough script (Loom)](#walkthrough-script-loom)

---

## Highlights

- **Correct, fully‑tested risk engine.** Every threshold and load rule from the
  brief is encoded in a pure, framework‑free module with 65 unit tests pinning
  the boundaries.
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
- **Dark mode** and **unit toggles** (mi/km, °F/°C, lb/kg), both persisted.
- **Printable/PDF trip sheet** for the cab.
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

Every provider URL is an environment variable (see `backend/.env.example`), so a
keyed provider (OpenRouteService, Mapbox, Tomorrow.io…) can be swapped in by
changing one adapter in `routing/services/` — no changes to the domain logic.

> **Note on alternatives:** OSRM's public server returns *up to* three routes; for
> some origin/destination pairs it finds only one or two genuinely distinct
> roads. The app scores and displays whatever it returns (1–3) and still
> recommends the best of them.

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

### 2 · Frontend (React SPA)

```bash
cd frontend
npm install
npm run dev                      # http://localhost:5173
```

The dev server defaults to the backend at `http://localhost:8000`. To point
elsewhere, set `VITE_API_BASE` (see `frontend/.env.example`).

Open <http://localhost:5173>, enter a trip (e.g. *Denver, CO → Salt Lake City,
UT*), and plan.

## Testing

The graded logic — risk classification, load rules, checkpoint sampling, ETA,
and recommendation — is covered by unit tests:

```bash
cd backend
pytest -q           # 65 tests
```

Front‑end type safety is enforced on every build (`tsc --noEmit`); run it alone
with `npm run lint` in `frontend/`.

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

Errors: `400` for invalid input, `502` (`upstream_unavailable`) if a provider
fails.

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
│   │   │   ├── geocoding.py   #   Nominatim
│   │   │   ├── routing.py     #   OSRM
│   │   │   ├── weather.py     #   Open‑Meteo
│   │   │   ├── http.py        #   pooled session, retries, TTL cache
│   │   │   └── planner_service.py  # orchestration
│   │   ├── serializers.py     # request validation + response shaping
│   │   ├── views.py           # /api/plan/, /api/health/
│   │   └── tests/             # 65 unit tests
│   ├── truckrouting/          # Django project (settings, urls, wsgi)
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── components/        # TripForm, MapView, RouteList, Heatmap…
│       ├── lib/               # risk colors, geometry coloring
│       ├── api.ts  types.ts   # typed API client + wire types
│       └── App.tsx
├── .github/workflows/ci.yml   # backend tests + frontend build on every push
├── docker-compose.yml         # full stack: docker compose up --build
├── render.yaml                # one‑click deploy (both tiers)
└── README.md
```

## Design decisions & trade‑offs

- **Pure domain vs. service layer.** The brief weights logic correctness at 40%,
  so the rules live in dependency‑free modules that are trivial to test and read.
  I/O is quarantined in adapters.
- **Send the whole forecast cube.** The heatmap ships every cell's full 0–48 h
  series (~120 cells × 49 h). It's a modest payload and makes the slider
  instant — no loading spinner between hours. If corridors grew much larger I'd
  stream tiles or downsample server‑side.
- **Proportional ETA.** Interpolating arrival time by distance assumes a roughly
  constant effective speed. It's accurate enough for hour‑granularity weather and
  avoids depending on per‑step durations that not every routing backend exposes.
- **Batched weather calls.** Open‑Meteo accepts comma‑separated coordinates, so a
  whole route's checkpoints are one request; a small TTL cache avoids re‑hitting
  the free services during a session.
- **No‑Travel above Severe in ranking.** A refinement of the brief: a route that
  is impassable for the load must never outrank a merely severe one.
- **Where I'd go next** (deliberately out of scope per "correctness over extra
  features"): per‑checkpoint weather confidence, avoid‑area routing to route
  *around* No‑Travel segments, and persisted trip history.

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
