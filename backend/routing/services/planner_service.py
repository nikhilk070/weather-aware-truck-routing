"""Orchestration: turn a user request into a fully-scored :class:`Plan`.

This is the only place where the (impure) provider adapters and the (pure)
domain logic meet.  It owns the sequence -- geocode, route, sample, fetch
weather, score, recommend, build heatmap -- and the choices that keep the free
upstream services within polite limits (batched weather calls, a bounded,
deduplicated heatmap grid).
"""

from __future__ import annotations

from datetime import datetime, timedelta

from django.conf import settings

from ..domain.geo import Checkpoint, LatLng, corridor_points, sample_checkpoints
from ..domain.models import DepartureOptimizer, Heatmap, Place, Plan, Route
from ..domain.optimizer import optimize_departure
from ..domain.planner import build_route, eta_for, recommend
from . import geocoding, routing, weather

ALLOWED_INTERVALS = (10.0, 25.0, 50.0)
# Open-Meteo forecasts 16 days ahead.  A plan needs weather from departure
# through the drive, the 24 h best-time scan and the 48 h heatmap, so
# departures are limited to 10 days ahead.  Recent past departures still have
# weather data (e.g. a shared link opened a day later), so they are allowed.
MAX_DEPARTURE_AHEAD = timedelta(days=10)
MAX_DEPARTURE_AGO = timedelta(days=2)
DEPARTURE_WINDOW_HOURS = 24  # how far ahead the "best time to leave" scan looks
# Heatmap points are this far apart along the roads (wider on very long trips,
# so the corridor stays within HEATMAP_MAX_CELLS).  Independent of the
# checkpoint interval, so a 50-mile sampling still gets a continuous heatmap.
CORRIDOR_SPACING_MILES = 10.0


def _build_corridor(routes: list[Route], max_cells: int) -> list[LatLng]:
    """Evenly spaced, bounded set of points covering every route's road."""
    total_miles = sum(route.distance_miles for route in routes)
    spacing = max(CORRIDOR_SPACING_MILES, total_miles / max(1, max_cells))
    corridor = corridor_points([route.geometry for route in routes], spacing)
    if len(corridor) <= max_cells:
        return corridor
    # Shared road was sampled once, so this is rare; thin evenly to the cap.
    step = len(corridor) / max_cells
    return [corridor[int(i * step)] for i in range(max_cells)]


def create_plan(
    *,
    origin_query: str,
    destination_query: str,
    departure: datetime,
    load_lb: float,
    sample_interval_miles: float,
    heatmap_hours: int = 48,
) -> Plan:
    """Produce a complete routing plan.

    Args:
        origin_query, destination_query: Free-text locations.
        departure: Timezone-aware departure datetime (UTC recommended).
        load_lb: Truck load weight in pounds.
        sample_interval_miles: Weather sampling resolution (10, 25, or 50).
        heatmap_hours: Forecast horizon for the corridor heatmap (0..N).

    Raises:
        UpstreamError: if any third-party provider fails.
    """
    if sample_interval_miles not in ALLOWED_INTERVALS:
        raise ValueError(f"sample_interval_miles must be one of {ALLOWED_INTERVALS}")

    origin: Place = geocoding.geocode(origin_query)
    destination: Place = geocoding.geocode(destination_query)

    raw_routes = routing.fetch_routes(origin.location, destination.location, max_routes=3)

    routes: list[Route] = []
    for idx, raw in enumerate(raw_routes):
        checkpoints = sample_checkpoints(raw.geometry, sample_interval_miles)
        etas = [
            eta_for(departure, cp.cumulative_miles, raw.distance_miles, raw.duration_seconds)
            for cp in checkpoints
        ]
        samples = weather.fetch_checkpoint_weather([cp.location for cp in checkpoints], etas)
        routes.append(
            build_route(
                index=idx,
                label=raw.label,
                geometry=raw.geometry,
                distance_miles=raw.distance_miles,
                duration_seconds=raw.duration_seconds,
                checkpoints=checkpoints,
                weather=samples,
                departure=departure,
                load_lb=load_lb,
            )
        )

    recommended_index = recommend(routes)

    optimizer = _optimize_departure(routes[recommended_index], departure, load_lb)

    corridor = _build_corridor(routes, settings.HEATMAP_MAX_CELLS)
    heatmap: Heatmap = weather.fetch_corridor_heatmap(corridor, departure, heatmap_hours)

    return Plan(
        origin=origin,
        destination=destination,
        departure=departure,
        load_lb=load_lb,
        sample_interval_miles=sample_interval_miles,
        routes=routes,
        recommended_index=recommended_index,
        heatmap=heatmap,
        departure_optimizer=optimizer,
    )


def _optimize_departure(route: Route, departure: datetime, load_lb: float) -> DepartureOptimizer:
    """Scan the next `DEPARTURE_WINDOW_HOURS` for the safest time to leave.

    One wide weather fetch covers the whole scan window for the recommended
    route's checkpoints, so every candidate departure is scored from memory.
    """
    # Re-derive plain geometry checkpoints from the scored route's checkpoints.
    checkpoints = [
        Checkpoint(
            location=cp.location,
            cumulative_miles=cp.cumulative_miles,
            segment_miles=cp.segment_miles,
        )
        for cp in route.checkpoints
    ]
    points = [cp.location for cp in checkpoints]
    window_end = departure + timedelta(
        hours=DEPARTURE_WINDOW_HOURS, seconds=route.duration_seconds
    )
    sampler = weather.build_weather_sampler(
        points, departure - timedelta(hours=1), window_end + timedelta(hours=1)
    )
    return optimize_departure(
        checkpoints=checkpoints,
        sampler=sampler,
        base_departure=departure,
        distance_miles=route.distance_miles,
        duration_seconds=route.duration_seconds,
        load_lb=load_lb,
        offsets_hours=list(range(0, DEPARTURE_WINDOW_HOURS + 1)),
    )
