"""HTTP-level tests for /api/plan/ validation and error responses.

Providers are faked; these pin the contract the frontend relies on: clear 400s
for bad input and unknown places, and 502s that never leak provider details.
"""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from routing import views
from routing.services import geocoding
from routing.services.http import UpstreamError


@pytest.fixture(autouse=True)
def _reset_throttle():
    cache.clear()


def _body(**overrides) -> dict:
    body = {
        "origin": "Fort Worth, TX",
        "destination": "Austin, TX",
        "departure": (timezone.now() + timedelta(hours=2)).isoformat(),
        "load_lb": 41200,
        "sample_interval_miles": 25,
    }
    body.update(overrides)
    return body


def _post(body: dict):
    return APIClient().post("/api/plan/", body, format="json")


@pytest.mark.parametrize("delta", [timedelta(days=11), timedelta(days=-3)])
def test_departure_outside_forecast_range_is_rejected(delta):
    resp = _post(_body(departure=(timezone.now() + delta).isoformat()))
    assert resp.status_code == 400
    assert "forecast range" in resp.json()["departure"][0]


def test_interval_must_be_10_25_or_50():
    resp = _post(_body(sample_interval_miles=30))
    assert resp.status_code == 400
    assert "sample_interval_miles" in resp.json()


def test_unknown_place_is_a_clear_400(monkeypatch):
    monkeypatch.setattr(geocoding, "get_json", lambda url, params: [])
    resp = _post(_body(origin="Nowhereville Zzz"))
    assert resp.status_code == 400
    data = resp.json()
    assert data["error"] == "location_not_found"
    assert "Nowhereville Zzz" in data["detail"]


def test_provider_failure_is_a_502_without_provider_details(monkeypatch):
    def fail(**_kwargs):
        raise UpstreamError("https://api.example.test/v1 returned HTTP 400: {secret payload}")

    monkeypatch.setattr(views, "create_plan", fail)
    resp = _post(_body())
    assert resp.status_code == 502
    detail = resp.json()["detail"]
    assert detail == views.UPSTREAM_UNAVAILABLE
    assert "http" not in detail.lower()
