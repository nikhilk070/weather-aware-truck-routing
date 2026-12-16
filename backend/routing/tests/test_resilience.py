"""Provider quotas and the weather cache.

Free providers (Open-Meteo: 5,000 location look-ups an hour) answer 429 when a
quota is used up, with a Retry-After of up to an hour.  The app must answer
quickly with a clear message instead of waiting, and must not spend quota on
weather it fetched moments ago.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from routing import views
from routing.domain.geo import LatLng
from routing.services import http, weather


class FakeResponse:
    def __init__(self, status_code: int, body: str = "{}") -> None:
        self.status_code, self.text = status_code, body

    def json(self):
        import json

        return json.loads(self.text)


def test_quota_errors_are_not_retried_or_waited_out():
    retry = http._session.get_adapter("https://example.test").max_retries
    assert 429 not in retry.status_forcelist
    assert retry.respect_retry_after_header is False


def test_429_raises_rate_limited(monkeypatch):
    monkeypatch.setattr(
        http._session, "request", lambda *a, **k: FakeResponse(429, '{"reason":"Hourly limit"}')
    )
    with pytest.raises(http.RateLimitedError):
        http.get_json("https://api.example.test/v1/forecast")


def test_plan_reports_rate_limit_as_503(monkeypatch):
    def quota(**_kwargs):
        raise http.RateLimitedError("weather quota used up")

    monkeypatch.setattr(views, "create_plan", quota)
    cache.clear()
    resp = APIClient().post(
        "/api/plan/",
        {
            "origin": "Fort Worth, TX",
            "destination": "Austin, TX",
            "departure": (datetime.now(UTC) + timedelta(hours=2)).isoformat(),
            "load_lb": 41200,
            "sample_interval_miles": 25,
        },
        format="json",
    )
    assert resp.status_code == 503
    assert resp.json() == {"error": "rate_limited", "detail": views.RATE_LIMITED}
    assert resp["Retry-After"] == "300"


def _fake_open_meteo(calls: list):
    def fake(url, *, params):
        lats = params["latitude"].split(",")
        calls.append(len(lats))
        hours = ["2026-12-17T14:00", "2026-12-17T15:00"]
        entry = {
            "hourly": {
                "time": hours,
                "wind_speed_10m": [10, 12],
                "rain": [0, 0],
                "snowfall": [0, 0],
                "temperature_2m": [50, 51],
            }
        }
        return [entry] * len(lats) if len(lats) > 1 else entry

    return fake


def test_weather_cache_fetches_only_new_locations(monkeypatch):
    weather._series_cache._store.clear()
    calls: list[int] = []
    monkeypatch.setattr(weather, "get_json", _fake_open_meteo(calls))
    start = datetime(2026, 12, 17, 14, tzinfo=UTC)
    end = start + timedelta(hours=1)
    a, b, c = LatLng(32.7, -97.3), LatLng(31.5, -97.1), LatLng(30.3, -97.7)

    first = weather._fetch_hourly([a, b], start, end)
    again = weather._fetch_hourly([a, b], start, end)
    mixed = weather._fetch_hourly([b, c, a], start, end)

    assert calls == [2, 1]  # nothing re-fetched; only `c` was new
    assert again == first
    assert len(mixed) == 3 and mixed[0] == first[1] and mixed[2] == first[0]


def test_weather_cache_is_per_time_window(monkeypatch):
    weather._series_cache._store.clear()
    calls: list[int] = []
    monkeypatch.setattr(weather, "get_json", _fake_open_meteo(calls))
    start = datetime(2026, 12, 17, 14, tzinfo=UTC)
    p = LatLng(32.7, -97.3)
    weather._fetch_hourly([p], start, start + timedelta(hours=1))
    weather._fetch_hourly([p], start, start + timedelta(hours=5))
    assert calls == [1, 1]
