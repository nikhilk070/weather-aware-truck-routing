"""Tests for the Google Maps Platform adapters (routing and place search).

Google's servers are faked: these pin the request shapes, the response
parsing, and how "no match" and "request denied" are told apart.
"""

from __future__ import annotations

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from routing.domain.geo import LatLng
from routing.services import geocoding, google, routing
from routing.services.http import UpstreamError, redact

KEY = "test-server-key"


@pytest.fixture
def google_key(settings):
    settings.GOOGLE_MAPS_API_KEY = KEY
    geocoding._cache._store.clear()  # earlier tests may have cached a place


def _encode(points: list[tuple[float, float]]) -> str:
    """Google's polyline encoding, to build fake responses."""
    out, prev = [], (0, 0)
    for lat, lng in points:
        cur = (round(lat * 1e5), round(lng * 1e5))
        for delta in (cur[0] - prev[0], cur[1] - prev[1]):
            value = ~(delta << 1) if delta < 0 else delta << 1
            while value >= 0x20:
                out.append(chr((0x20 | (value & 0x1F)) + 63))
                value >>= 5
            out.append(chr(value + 63))
        prev = cur
    return "".join(out)


# --- Shared helpers ------------------------------------------------------------


def test_decode_polyline_matches_googles_documented_example():
    points = google.decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
    assert [(p.lat, p.lng) for p in points] == [
        pytest.approx((38.5, -120.2)),
        pytest.approx((40.7, -120.95)),
        pytest.approx((43.252, -126.453)),
    ]


def test_decode_round_trips_the_encoder():
    line = [(32.78, -96.8), (31.5, -96.1), (29.76, -95.37)]
    decoded = google.decode_polyline(_encode(line))
    assert [(p.lat, p.lng) for p in decoded] == [pytest.approx(p) for p in line]


def test_redact_hides_keys_in_urls():
    text = "GET https://maps.googleapis.com/x?address=Austin&key=AIzaSECRET&region=us failed"
    assert "AIzaSECRET" not in redact(text)
    assert "key=REDACTED&region=us" in redact(text)


# --- Routes API ---------------------------------------------------------------

ORIGIN, DESTINATION = LatLng(32.78, -96.80), LatLng(29.76, -95.37)


def _route(lat_offset: float, miles: float, hours: float) -> dict:
    steps = 40
    line = []
    for i in range(steps + 1):
        f = i / steps
        bow = lat_offset * (1 - abs(2 * f - 1))
        line.append(
            (
                ORIGIN.lat + (DESTINATION.lat - ORIGIN.lat) * f + bow,
                ORIGIN.lng + (DESTINATION.lng - ORIGIN.lng) * f,
            )
        )
    return {
        "distanceMeters": int(miles * routing.METERS_PER_MILE),
        "duration": f"{int(hours * 3600)}s",
        "polyline": {"encodedPolyline": _encode(line)},
    }


class FakeRoutesApi:
    def __init__(self, direct: list[dict], detours: list[dict]) -> None:
        self.direct, self.detours, self.calls = direct, list(detours), []

    def __call__(self, url: str, *, body: dict, headers: dict) -> dict:
        self.calls.append((url, body, headers))
        if "intermediates" not in body:
            return {"routes": self.direct}
        return {"routes": [self.detours.pop(0)]} if self.detours else {}


def test_google_routes_request_and_three_alternatives(google_key, monkeypatch):
    fake = FakeRoutesApi([_route(0, 240, 4), _route(0.4, 262, 4.5), _route(-0.4, 265, 4.6)], [])
    monkeypatch.setattr(routing, "post_json", fake)
    routes = routing.fetch_routes(ORIGIN, DESTINATION)

    assert [r.label for r in routes] == ["Primary", "Alternate A", "Alternate B"]
    assert routes[0].distance_miles == pytest.approx(240, abs=0.01)
    assert routes[0].duration_seconds == 4 * 3600
    url, body, headers = fake.calls[0]
    assert len(fake.calls) == 1
    assert body["computeAlternativeRoutes"] is True and body["travelMode"] == "DRIVE"
    assert body["origin"]["location"]["latLng"] == {"latitude": 32.78, "longitude": -96.8}
    assert headers["X-Goog-Api-Key"] == KEY
    assert "routes.polyline.encodedPolyline" in headers["X-Goog-FieldMask"]
    assert KEY not in url


def test_google_shortfall_uses_pass_through_detours(google_key, monkeypatch):
    fake = FakeRoutesApi([_route(0, 240, 4)], [_route(0.4, 270, 4.8), _route(-0.4, 275, 5)])
    monkeypatch.setattr(routing, "post_json", fake)
    routes = routing.fetch_routes(ORIGIN, DESTINATION)

    assert len(routes) == 3
    _, detour_body, _ = fake.calls[1]
    assert detour_body["computeAlternativeRoutes"] is False
    assert detour_body["intermediates"][0]["via"] is True


def test_google_no_route_is_an_upstream_error(google_key, monkeypatch):
    monkeypatch.setattr(routing, "post_json", FakeRoutesApi([], []))
    with pytest.raises(UpstreamError):
        routing.fetch_routes(ORIGIN, DESTINATION)


# --- Geocoding + Places --------------------------------------------------------


def test_google_geocode_parses_the_top_result(google_key, monkeypatch):
    seen = {}

    def fake(url, *, params):
        seen.update(params)
        return {
            "status": "OK",
            "results": [
                {
                    "formatted_address": "Austin, TX, USA",
                    "geometry": {"location": {"lat": 30.2672, "lng": -97.7431}},
                }
            ],
        }

    monkeypatch.setattr(geocoding, "get_json", fake)
    place = geocoding.geocode("Austin, TX")
    assert place.label == "Austin, TX, USA"
    assert (place.location.lat, place.location.lng) == (30.2672, -97.7431)
    assert seen["address"] == "Austin, TX" and seen["key"] == KEY


def test_google_zero_results_is_not_found(google_key, monkeypatch):
    monkeypatch.setattr(
        geocoding, "get_json", lambda url, *, params: {"status": "ZERO_RESULTS", "results": []}
    )
    with pytest.raises(geocoding.PlaceNotFoundError):
        geocoding.geocode("Qwxzzy Plorbtown")


def _denied_google_then_nominatim(url, *, params):
    if "googleapis" in url:
        return {"status": "REQUEST_DENIED", "error_message": "API key not valid"}
    return [{"display_name": "Austin, Travis County, Texas", "lat": "30.27", "lon": "-97.74"}]


def test_google_denied_request_falls_back_to_the_free_geocoder(google_key, monkeypatch, settings):
    settings.GOOGLE_GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
    monkeypatch.setattr(geocoding, "get_json", _denied_google_then_nominatim)
    place = geocoding.geocode("Austin, TX")
    assert place.label == "Austin, Travis County, Texas"
    assert (place.location.lat, place.location.lng) == (30.27, -97.74)


def test_a_failed_google_service_is_paused_then_tried_again(google_key, monkeypatch):
    calls = []

    def google_routes():
        calls.append("google")
        raise UpstreamError("403 Permission denied on the service")

    assert google.with_fallback("routes", google_routes, lambda: "osrm") == "osrm"
    assert google.with_fallback("routes", google_routes, lambda: "osrm") == "osrm"
    assert calls == ["google"]  # paused: the second request went straight to OSRM
    assert google.available("geocoding")  # other Google services are unaffected

    monkeypatch.setattr(google.time, "monotonic", lambda: 10**9)  # pause is over
    assert google.with_fallback("routes", google_routes, lambda: "osrm") == "osrm"
    assert calls == ["google", "google"]


def test_google_finding_nothing_is_an_answer_not_a_failure(google_key):
    def no_route():
        raise routing.NoResultError("Google Routes found no route")

    with pytest.raises(UpstreamError):
        google.with_fallback("routes", no_route, lambda: "osrm")
    assert google.available("routes")


def test_plan_survives_routes_api_being_refused(google_key, monkeypatch):
    """The live failure: the key lacks the Routes API, so OSRM plans the trip."""

    def refused(url, *, body, headers):
        raise UpstreamError("HTTP 403 from routes.googleapis.com: PERMISSION_DENIED")

    osrm_calls = []

    def osrm(url, *, params=None, headers=None):
        osrm_calls.append(url)
        return {
            "code": "Ok",
            "routes": [
                {
                    "geometry": {"coordinates": [[-96.8, 32.78], [-96.0, 31.5], [-95.37, 29.76]]},
                    "distance": 386_000.0,
                    "duration": 14_400.0,
                }
            ],
        }

    monkeypatch.setattr(routing, "post_json", refused)
    monkeypatch.setattr(routing, "get_json", osrm)
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert routes[0].label == "Primary"
    assert routes[0].distance_miles == pytest.approx(386_000 / routing.METERS_PER_MILE)
    assert osrm_calls
    body = APIClient().get("/api/health/").json()
    assert body["providers"]["routing"] == "osrm"  # health shows who answers now


def test_google_autocomplete_returns_text_suggestions(google_key, monkeypatch):
    def fake(url, *, body, headers):
        assert body["input"] == "Austi" and headers["X-Goog-Api-Key"] == KEY
        return {
            "suggestions": [
                {"placePrediction": {"text": {"text": "Austin, TX, USA"}}},
                {"queryPrediction": {"text": {"text": "austin restaurants"}}},
                {"placePrediction": {"text": {"text": "Austintown, OH, USA"}}},
            ]
        }

    monkeypatch.setattr(geocoding, "post_json", fake)
    cache.clear()
    resp = APIClient().get("/api/geocode/", {"q": "Austi"})
    assert resp.json()["results"] == [
        {"query": "Austi", "label": "Austin, TX, USA", "lat": None, "lng": None},
        {"query": "Austi", "label": "Austintown, OH, USA", "lat": None, "lng": None},
    ]


def test_health_names_providers_without_the_key(google_key):
    cache.clear()
    body = APIClient().get("/api/health/").json()
    assert body["providers"] == {
        "routing": "google",
        "geocoding": "google",
        "weather": "open-meteo",
    }
    assert KEY not in str(body)
