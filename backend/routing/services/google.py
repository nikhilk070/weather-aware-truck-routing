"""Shared helpers for the Google Maps Platform adapters.

Google is used for routing (Routes API) and place search (Geocoding API and
Places API autocomplete) when ``GOOGLE_MAPS_API_KEY`` is set; otherwise the
key-free OpenStreetMap providers are used.  The key stays on the server: it is
sent in a request header where the API allows it, and redacted from any error
message (see ``http.redact``).
"""

from __future__ import annotations

from django.conf import settings

from ..domain.geo import LatLng


def enabled() -> bool:
    """True when a Google Maps server key is configured."""
    return bool(settings.GOOGLE_MAPS_API_KEY)


def headers(field_mask: str | None = None) -> dict[str, str]:
    """Headers for Google's newer JSON APIs (Routes, Places)."""
    out = {"X-Goog-Api-Key": settings.GOOGLE_MAPS_API_KEY}
    if field_mask:
        # Google bills and responds per requested field; ask only for what is used.
        out["X-Goog-FieldMask"] = field_mask
    return out


def lat_lng(point: LatLng) -> dict:
    """A point in the Routes API's ``Location`` shape."""
    return {"location": {"latLng": {"latitude": point.lat, "longitude": point.lng}}}


def decode_polyline(encoded: str) -> list[LatLng]:
    """Decode Google's Encoded Polyline Algorithm Format (precision 5).

    Each coordinate is a zig-zag encoded delta from the previous one, split
    into 5-bit chunks offset by 63 into printable ASCII.
    """
    points: list[LatLng] = []
    index = lat = lng = 0
    while index < len(encoded):
        deltas = []
        for _ in range(2):
            result = shift = 0
            while True:
                chunk = ord(encoded[index]) - 63
                index += 1
                result |= (chunk & 0x1F) << shift
                shift += 5
                if chunk < 0x20:
                    break
            deltas.append(~(result >> 1) if result & 1 else result >> 1)
        lat += deltas[0]
        lng += deltas[1]
        points.append(LatLng(lat=lat / 1e5, lng=lng / 1e5))
    return points
