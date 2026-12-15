"""Routing: origin/destination -> up to three alternative routes.

Default provider is the public **OSRM** demo server (no API key), which returns
alternative routes with full geometry plus distance and duration.  The adapter
normalises the response into provider-agnostic ``RawRoute`` objects so the rest
of the app never sees OSRM specifics.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.conf import settings

from ..domain.geo import LatLng
from .http import UpstreamError, get_json

METERS_PER_MILE = 1609.344
_ALT_LABELS = ("Primary", "Alternate A", "Alternate B", "Alternate C", "Alternate D")


@dataclass(frozen=True)
class RawRoute:
    """Provider-neutral route: geometry plus total distance and duration."""

    label: str
    geometry: list[LatLng]
    distance_miles: float
    duration_seconds: float


def fetch_routes(origin: LatLng, destination: LatLng, *, max_routes: int = 3) -> list[RawRoute]:
    """Return up to ``max_routes`` alternative routes, best first.

    Raises:
        UpstreamError: if the provider fails or returns no route.
    """
    coords = f"{origin.lng},{origin.lat};{destination.lng},{destination.lat}"
    url = f"{settings.OSRM_URL.rstrip('/')}/route/v1/driving/{coords}"
    data = get_json(
        url,
        params={
            # Ask for more alternatives than needed to improve the odds of
            # getting the full set, then keep the best `max_routes` below.
            "alternatives": str(max(1, max_routes)),
            "overview": "full",
            "geometries": "geojson",
            "annotations": "false",
        },
    )

    if data.get("code") != "Ok" or not data.get("routes"):
        raise UpstreamError(f"routing failed: {data.get('message', data.get('code', 'unknown'))}")

    routes: list[RawRoute] = []
    for i, route in enumerate(data["routes"][:max_routes]):
        geometry = [LatLng(lat=lat, lng=lng) for lng, lat in route["geometry"]["coordinates"]]
        if len(geometry) < 2:
            continue
        label = _ALT_LABELS[i] if i < len(_ALT_LABELS) else f"Route {i + 1}"
        routes.append(
            RawRoute(
                label=label,
                geometry=geometry,
                distance_miles=route["distance"] / METERS_PER_MILE,
                duration_seconds=float(route["duration"]),
            )
        )

    if not routes:
        raise UpstreamError("routing provider returned no usable routes")
    return routes
