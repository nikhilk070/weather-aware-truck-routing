"""Shared helpers for the Google Maps Platform adapters.

Google is used for routing (Routes API) and place search (Geocoding API and
Places API autocomplete) when ``GOOGLE_MAPS_API_KEY`` is set; otherwise the
key-free OpenStreetMap providers are used.  The key stays on the server: it is
sent in a request header where the API allows it, and redacted from any error
message (see ``http.redact``).

Google is an upgrade, never a dependency: if a Google service refuses or fails
(an API not enabled for the key, a quota, an outage) the request is answered by
the free provider instead, and that service is skipped for a while.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from typing import TypeVar

from django.conf import settings

from ..domain.geo import LatLng
from .http import NoResultError, UpstreamError

logger = logging.getLogger(__name__)
T = TypeVar("T")

# After a failure, a Google service rests this long before it is tried again,
# so a key without that API enabled costs one failed call, not one per request.
PAUSE_SECONDS = 300.0
_paused_until: dict[str, float] = {}


def enabled() -> bool:
    """True when a Google Maps server key is configured."""
    return bool(settings.GOOGLE_MAPS_API_KEY)


def available(service: str) -> bool:
    """True when ``service`` should be asked: a key is set and it has not just failed."""
    return enabled() and time.monotonic() >= _paused_until.get(service, 0.0)


def with_fallback(service: str, use_google: Callable[[], T], use_free: Callable[[], T]) -> T:
    """Answer from Google's ``service`` when available, otherwise from the free provider.

    "Google found nothing" (``NoResultError``) is an answer and is raised as
    is; any other Google failure pauses ``service`` and falls back.
    """
    if available(service):
        try:
            return use_google()
        except NoResultError:
            raise
        except UpstreamError as exc:
            _paused_until[service] = time.monotonic() + PAUSE_SECONDS
            logger.warning(
                "Google %s failed, using the free provider for %d min: %s",
                service, PAUSE_SECONDS // 60, exc,
            )
    return use_free()


def resume_all() -> None:
    """Forget earlier failures (tests, or after fixing the key)."""
    _paused_until.clear()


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
