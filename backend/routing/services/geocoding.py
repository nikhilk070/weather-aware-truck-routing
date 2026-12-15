"""Geocoding: free-text place -> coordinates.

Default provider is OpenStreetMap **Nominatim** (no API key).  The function is
small and isolated so an API-key provider (e.g. OpenRouteService / Mapbox) can
be dropped in by changing this one module.
"""

from __future__ import annotations

from django.conf import settings

from ..domain.geo import LatLng
from ..domain.models import Place
from .http import TTLCache, UpstreamError, get_json

_cache = TTLCache(ttl_seconds=60 * 60)  # places rarely move within an hour


def geocode(query: str) -> Place:
    """Resolve a free-text location to a :class:`Place`.

    Raises:
        UpstreamError: if the provider fails or returns no match.
    """
    q = query.strip()
    if not q:
        raise UpstreamError("empty location query")

    cached = _cache.get(q.lower())
    if cached is not None:
        return cached

    data = get_json(
        settings.GEOCODE_URL,
        params={
            "q": q,
            "format": "jsonv2",
            "limit": 1,
            "addressdetails": 0,
        },
    )
    if not isinstance(data, list) or not data:
        raise UpstreamError(f"no location found for '{query}'")

    top = data[0]
    try:
        place = Place(
            query=query,
            label=top.get("display_name", query),
            location=LatLng(lat=float(top["lat"]), lng=float(top["lon"])),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise UpstreamError(f"malformed geocoding response for '{query}'") from exc

    _cache.set(q.lower(), place)
    return place


def suggest(query: str, *, limit: int = 5) -> list[Place]:
    """Return up to ``limit`` autocomplete suggestions for a partial query.

    Returns an empty list (rather than raising) for very short or empty input,
    so the UI can call it on every keystroke without special-casing.
    """
    q = query.strip()
    if len(q) < 3:
        return []

    data = get_json(
        settings.GEOCODE_URL,
        params={"q": q, "format": "jsonv2", "limit": limit, "addressdetails": 0},
    )
    if not isinstance(data, list):
        return []

    suggestions: list[Place] = []
    for item in data:
        try:
            suggestions.append(
                Place(
                    query=query,
                    label=item.get("display_name", query),
                    location=LatLng(lat=float(item["lat"]), lng=float(item["lon"])),
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return suggestions


def reverse(lat: float, lng: float) -> Place:
    """Resolve coordinates to a human-readable place (for 'use my location')."""
    data = get_json(
        settings.GEOCODE_REVERSE_URL,
        params={"lat": lat, "lon": lng, "format": "jsonv2"},
    )
    if not isinstance(data, dict) or "display_name" not in data:
        raise UpstreamError("could not resolve those coordinates to a place")
    return Place(query=f"{lat},{lng}", label=data["display_name"], location=LatLng(lat, lng))
