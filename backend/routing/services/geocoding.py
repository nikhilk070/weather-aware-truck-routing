"""Geocoding: free-text place -> coordinates, autocomplete, reverse lookup.

Two providers, chosen by configuration:

* **Google** (Geocoding API, Places API autocomplete) when
  ``GOOGLE_MAPS_API_KEY`` is set.
* OpenStreetMap **Nominatim** otherwise (no API key).

Callers only see :class:`Place` / :class:`PlaceSuggestion` values and two
errors: :class:`PlaceNotFoundError` (the user's text matches nothing) and
:class:`UpstreamError` (the provider failed).
"""

from __future__ import annotations

from django.conf import settings

from ..domain.geo import LatLng
from ..domain.models import Place, PlaceSuggestion
from . import google
from .http import NoResultError, TTLCache, UpstreamError, get_json, post_json

_cache = TTLCache(ttl_seconds=60 * 60)  # places rarely move within an hour
MIN_SUGGEST_CHARS = 3


class PlaceNotFoundError(Exception):
    """The geocoder answered, but found no place matching the user's text."""

    def __init__(self, query: str) -> None:
        super().__init__(f"no location found for '{query}'")
        self.query = query


def geocode(query: str) -> Place:
    """Resolve a free-text location to a :class:`Place`.

    Raises:
        PlaceNotFoundError: if nothing matches ``query``.
        UpstreamError: if the provider fails.
    """
    q = query.strip()
    if not q:
        raise PlaceNotFoundError(query)

    cached = _cache.get(q.lower())
    if cached is not None:
        return cached

    place = google.with_fallback(
        "geocoding", lambda: _google_geocode(query), lambda: _nominatim_geocode(query)
    )
    _cache.set(q.lower(), place)
    return place


def suggest(query: str, *, limit: int = 5) -> list[PlaceSuggestion]:
    """Return up to ``limit`` autocomplete suggestions for a partial query.

    Returns an empty list (rather than raising) for very short or empty input,
    so the UI can call it on every keystroke without special-casing.
    """
    q = query.strip()
    if len(q) < MIN_SUGGEST_CHARS:
        return []
    return google.with_fallback(
        "places", lambda: _google_suggest(q, limit), lambda: _nominatim_suggest(q, limit)
    )


def reverse(lat: float, lng: float) -> Place:
    """Resolve coordinates to a human-readable place (for 'use my location')."""
    label = google.with_fallback(
        "geocoding", lambda: _google_reverse(lat, lng), lambda: _nominatim_reverse(lat, lng)
    )
    return Place(query=f"{lat},{lng}", label=label, location=LatLng(lat, lng))


# --- Google -----------------------------------------------------------------


def _google_geocode_request(params: dict) -> list[dict]:
    """Call the Geocoding API; return its results ([] for no match)."""
    data = get_json(
        settings.GOOGLE_GEOCODE_URL,
        params={**params, "key": settings.GOOGLE_MAPS_API_KEY},
    )
    status = data.get("status") if isinstance(data, dict) else None
    if status == "ZERO_RESULTS":
        return []
    if status != "OK":
        # REQUEST_DENIED, OVER_QUERY_LIMIT, ...: a provider problem, not the user's.
        raise UpstreamError(f"Google Geocoding status {status}: {data.get('error_message', '')}")
    return data.get("results") or []


def _google_geocode(query: str) -> Place:
    # `region=us` prefers US matches for ambiguous names without excluding others.
    results = _google_geocode_request({"address": query, "region": "us"})
    if not results:
        raise PlaceNotFoundError(query)
    top = results[0]
    try:
        loc = top["geometry"]["location"]
        return Place(
            query=query,
            label=top.get("formatted_address", query),
            location=LatLng(lat=float(loc["lat"]), lng=float(loc["lng"])),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise UpstreamError(f"malformed Google geocoding result for '{query}'") from exc


def _google_reverse(lat: float, lng: float) -> str:
    results = _google_geocode_request({"latlng": f"{lat},{lng}"})
    if not results or "formatted_address" not in results[0]:
        raise NoResultError("could not resolve those coordinates to a place")
    return results[0]["formatted_address"]


def _google_suggest(query: str, limit: int) -> list[PlaceSuggestion]:
    """Places API (New) autocomplete.

    Predictions carry text only, no coordinates: the chosen label is geocoded
    when the trip is planned, exactly like typed text.
    """
    data = post_json(
        settings.GOOGLE_PLACES_AUTOCOMPLETE_URL,
        body={"input": query, "regionCode": "us"},
        headers=google.headers("suggestions.placePrediction.text.text"),
    )
    out: list[PlaceSuggestion] = []
    for item in data.get("suggestions") or []:
        text = ((item.get("placePrediction") or {}).get("text") or {}).get("text")
        if text:
            out.append(PlaceSuggestion(query=query, label=text, location=None))
        if len(out) >= limit:
            break
    return out


# --- OpenStreetMap Nominatim --------------------------------------------------


def _nominatim_geocode(query: str) -> Place:
    data = get_json(
        settings.GEOCODE_URL,
        params={"q": query.strip(), "format": "jsonv2", "limit": 1, "addressdetails": 0},
    )
    if not isinstance(data, list):
        raise UpstreamError(f"unexpected geocoding response for '{query}'")
    if not data:
        raise PlaceNotFoundError(query)
    top = data[0]
    try:
        return Place(
            query=query,
            label=top.get("display_name", query),
            location=LatLng(lat=float(top["lat"]), lng=float(top["lon"])),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise UpstreamError(f"malformed geocoding response for '{query}'") from exc


def _nominatim_suggest(query: str, limit: int) -> list[PlaceSuggestion]:
    data = get_json(
        settings.GEOCODE_URL,
        params={"q": query, "format": "jsonv2", "limit": limit, "addressdetails": 0},
    )
    if not isinstance(data, list):
        return []
    suggestions: list[PlaceSuggestion] = []
    for item in data:
        try:
            suggestions.append(
                PlaceSuggestion(
                    query=query,
                    label=item.get("display_name", query),
                    location=LatLng(lat=float(item["lat"]), lng=float(item["lon"])),
                )
            )
        except (KeyError, TypeError, ValueError):
            continue
    return suggestions


def _nominatim_reverse(lat: float, lng: float) -> str:
    data = get_json(
        settings.GEOCODE_REVERSE_URL,
        params={"lat": lat, "lon": lng, "format": "jsonv2"},
    )
    if not isinstance(data, dict) or "display_name" not in data:
        raise UpstreamError("could not resolve those coordinates to a place")
    return data["display_name"]
