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
