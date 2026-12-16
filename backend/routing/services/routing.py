"""Routing: origin/destination -> three alternative routes.

Two providers, chosen by configuration:

* **Google Routes API** when ``GOOGLE_MAPS_API_KEY`` is set.
* The public **OSRM** demo server otherwise (no API key), or when Google fails.

Both are normalised into provider-agnostic ``RawRoute`` objects so the rest of
the app never sees provider specifics.

Either provider may find fewer than three alternatives for a trip.  The brief
asks for three route options, so the shortfall is filled with *detour routes*:
the trip is re-routed through a point beside it, and the result is kept only if
it is a genuinely different, reasonable road (see ``_is_useful_alternative``).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, replace

from django.conf import settings

from ..domain.geo import LatLng, backtrack_fraction, detour_waypoint, shared_road_fraction
from . import google
from .http import NoResultError, UpstreamError, get_json, post_json

logger = logging.getLogger(__name__)

METERS_PER_MILE = 1609.344
_ALT_LABELS = ("Primary", "Alternate A", "Alternate B", "Alternate C", "Alternate D")

# Where to look for detour routes, tried in order, as (position along the trip,
# distance from the straight line as a share of its length; + is left of travel).
# Close to the direct line at the midpoint first, then wider, then off-centre.
DETOUR_WAYPOINTS = (
    (0.5, 0.15),
    (0.5, -0.15),
    (0.5, 0.3),
    (0.5, -0.3),
    (0.33, 0.2),
    (0.33, -0.2),
    (0.67, 0.2),
    (0.67, -0.2),
)
# A route is only offered if it is at most this much longer than the primary,
# in both distance and driving time (a slow back-road detour is no real option)...
MAX_DETOUR_RATIO = 1.6
# ...shares less than this share of its road with every route already found...
MAX_SHARED_ROAD = 0.85
# ...and does not double back on itself (a dead-end spur to reach the waypoint).
MAX_BACKTRACK = 0.03


@dataclass(frozen=True)
class RawRoute:
    """Provider-neutral route: geometry plus total distance and duration."""

    label: str
    geometry: list[LatLng]
    distance_miles: float
    duration_seconds: float


def fetch_routes(origin: LatLng, destination: LatLng, *, max_routes: int = 3) -> list[RawRoute]:
    """Return up to ``max_routes`` distinct routes, the provider's best first.

    Raises:
        UpstreamError: if the provider fails or returns no route.
    """
    found = _request_routes([origin, destination], alternatives=max_routes)
    if not found:
        raise UpstreamError("routing provider returned no usable routes")
    # The provider's own alternatives can be near-copies of the primary road.
    routes = [found[0]]
    for route in found[1:]:
        if len(routes) < max_routes and _is_useful_alternative(route, found[0], routes):
            routes.append(route)
    if len(routes) < max_routes:
        routes += _detour_routes(origin, destination, routes, needed=max_routes - len(routes))
    return [
        replace(route, label=_ALT_LABELS[i] if i < len(_ALT_LABELS) else f"Route {i + 1}")
        for i, route in enumerate(routes)
    ]


def _request_routes(waypoints: list[LatLng], *, alternatives: int) -> list[RawRoute]:
    """One routing request through ``waypoints`` (origin, optional via, destination).

    ``alternatives`` is only honoured for two waypoints; providers do not
    compute alternatives for a trip with a pass-through point.
    """
    return google.with_fallback(
        "routes",
        lambda: _google_routes(waypoints, alternatives=alternatives),
        lambda: _osrm_routes(waypoints, alternatives=alternatives),
    )


def _google_routes(waypoints: list[LatLng], *, alternatives: int) -> list[RawRoute]:
    """Routes API ``computeRoutes``: up to three routes for a plain A-to-B trip."""
    origin, *vias, destination = waypoints
    body: dict = {
        "origin": google.lat_lng(origin),
        "destination": google.lat_lng(destination),
        "travelMode": "DRIVE",
        # Departure-time traffic is not modelled; ETAs are interpolated along the
        # route, the same for every provider.  This also keeps to the basic tier.
        "routingPreference": "TRAFFIC_UNAWARE",
        "computeAlternativeRoutes": alternatives > 1 and not vias,
        "polylineQuality": "HIGH_QUALITY",
    }
    if vias:
        # Pass-through points shape a detour without adding a stop.
        body["intermediates"] = [{**google.lat_lng(v), "via": True} for v in vias]
    data = post_json(
        settings.GOOGLE_ROUTES_URL,
        body=body,
        headers=google.headers(
            "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline"
        ),
    )
    routes: list[RawRoute] = []
    for route in data.get("routes") or []:
        try:
            geometry = google.decode_polyline(route["polyline"]["encodedPolyline"])
            distance_miles = route["distanceMeters"] / METERS_PER_MILE
            duration_seconds = float(str(route["duration"]).rstrip("s"))
        except (KeyError, TypeError, ValueError, IndexError):
            continue  # an unusable route is skipped, not fatal
        if len(geometry) >= 2:
            routes.append(
                RawRoute(
                    label="",
                    geometry=geometry,
                    distance_miles=distance_miles,
                    duration_seconds=duration_seconds,
                )
            )
    if not routes:
        raise NoResultError("Google Routes found no route")
    return routes


def _osrm_routes(waypoints: list[LatLng], *, alternatives: int) -> list[RawRoute]:
    """OSRM ``route`` service: alternatives only for a plain A-to-B trip."""
    coords = ";".join(f"{p.lng},{p.lat}" for p in waypoints)
    url = f"{settings.OSRM_URL.rstrip('/')}/route/v1/driving/{coords}"
    data = get_json(
        url,
        params={
            "alternatives": str(alternatives) if alternatives > 1 else "false",
            "overview": "full",
            "geometries": "geojson",
            "annotations": "false",
        },
    )
    if data.get("code") != "Ok" or not data.get("routes"):
        raise UpstreamError(f"routing failed: {data.get('message', data.get('code', 'unknown'))}")

    routes: list[RawRoute] = []
    for route in data["routes"]:
        geometry = [LatLng(lat=lat, lng=lng) for lng, lat in route["geometry"]["coordinates"]]
        if len(geometry) < 2:
            continue
        routes.append(
            RawRoute(
                label="",
                geometry=geometry,
                distance_miles=route["distance"] / METERS_PER_MILE,
                duration_seconds=float(route["duration"]),
            )
        )
    return routes


def _detour_routes(
    origin: LatLng, destination: LatLng, found: list[RawRoute], *, needed: int
) -> list[RawRoute]:
    """Find up to ``needed`` extra routes by routing through points beside the trip.

    Each candidate is optional: a failed request or an unsuitable road is
    skipped, so the plan degrades to fewer routes rather than failing.
    """
    extra: list[RawRoute] = []
    for along, offset in DETOUR_WAYPOINTS:
        if len(extra) >= needed:
            break
        via = detour_waypoint(origin, destination, offset, along=along)
        try:
            candidates = _request_routes([origin, via, destination], alternatives=1)
        except UpstreamError as exc:
            logger.info("Detour route via %s skipped: %s", via, exc)
            continue
        if candidates and _is_useful_alternative(candidates[0], found[0], found + extra):
            extra.append(candidates[0])
    return extra


def _is_useful_alternative(
    candidate: RawRoute, primary: RawRoute, existing: list[RawRoute]
) -> bool:
    """A route is worth offering if it is reasonable and genuinely different."""
    if candidate.distance_miles > primary.distance_miles * MAX_DETOUR_RATIO:
        return False
    if candidate.duration_seconds > primary.duration_seconds * MAX_DETOUR_RATIO:
        return False
    if backtrack_fraction(candidate.geometry) > MAX_BACKTRACK:
        return False
    return all(
        shared_road_fraction(candidate.geometry, route.geometry) < MAX_SHARED_ROAD
        for route in existing
    )
