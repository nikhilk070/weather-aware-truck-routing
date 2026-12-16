"""Tests for the routing adapter's guarantee of three distinct routes.

The OSRM HTTP call is replaced with a fake, so these run offline and pin down
how the adapter fills a shortfall of alternatives with detour routes.
"""

from __future__ import annotations

import pytest

from routing.domain.geo import LatLng
from routing.services import routing
from routing.services.http import UpstreamError

ORIGIN = LatLng(32.78, -96.80)  # Dallas
DESTINATION = LatLng(29.76, -95.37)  # Houston


def _osrm_route(points: list[tuple[float, float]], miles: float, hours: float) -> dict:
    return {
        "geometry": {"coordinates": [[lng, lat] for lat, lng in points]},
        "distance": miles * routing.METERS_PER_MILE,
        "duration": hours * 3600,
    }


def _line(lat_offset: float) -> list[tuple[float, float]]:
    """A road from Dallas to Houston bowed sideways by ``lat_offset`` degrees."""
    steps = 60
    out = []
    for i in range(steps + 1):
        f = i / steps
        bow = lat_offset * (1 - abs(2 * f - 1))  # 0 at the ends, full at the middle
        out.append(
            (
                ORIGIN.lat + (DESTINATION.lat - ORIGIN.lat) * f + bow,
                ORIGIN.lng + (DESTINATION.lng - ORIGIN.lng) * f,
            )
        )
    return out


DIRECT = _osrm_route(_line(0.0), 240, 4.0)


class FakeOsrm:
    """Answers the direct request, then one queued answer per detour request."""

    def __init__(self, direct: list[dict], detours: list[dict | Exception]) -> None:
        self.direct = direct
        self.detours = list(detours)
        self.detour_calls = 0

    def __call__(self, url: str, *, params: dict) -> dict:
        waypoints = url.rsplit("/", 1)[-1].split(";")
        if len(waypoints) == 2:
            return {"code": "Ok", "routes": self.direct}
        self.detour_calls += 1
        if not self.detours:
            return {"code": "NoRoute", "message": "Impossible route between points"}
        answer = self.detours.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return {"code": "Ok", "routes": [answer]}


@pytest.fixture
def fake_osrm(monkeypatch):
    def install(direct, detours=()):
        fake = FakeOsrm(direct, list(detours))
        monkeypatch.setattr(routing, "get_json", fake)
        return fake

    return install


def test_three_provider_routes_need_no_detours(fake_osrm):
    fake = fake_osrm(
        [DIRECT, _osrm_route(_line(0.4), 260, 4.5), _osrm_route(_line(-0.4), 262, 4.6)]
    )
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert [r.label for r in routes] == ["Primary", "Alternate A", "Alternate B"]
    assert fake.detour_calls == 0


def test_shortfall_is_filled_with_distinct_detours(fake_osrm):
    fake = fake_osrm(
        [DIRECT],
        detours=[
            _osrm_route(_line(0.4), 270, 4.8),
            _osrm_route(_line(-0.4), 275, 5.0),
        ],
    )
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert len(routes) == 3
    assert [round(r.distance_miles) for r in routes] == [240, 270, 275]
    assert routes[2].label == "Alternate B"
    assert fake.detour_calls == 2


def test_unsuitable_detours_are_skipped(fake_osrm):
    fake_osrm(
        [DIRECT],
        detours=[
            _osrm_route(_line(0.0), 241, 4.0),  # same road as the primary
            _osrm_route(_line(0.4), 240 * 1.7, 6.0),  # far too long
            _osrm_route(_line(0.45), 300, 4.0 * 1.7),  # far too slow
            UpstreamError("timeout"),  # provider hiccup
            _osrm_route(_line(-0.5), 280, 5.2),  # good
            _osrm_route(_line(0.5), 285, 5.4),  # good
        ],
    )
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert [round(r.distance_miles) for r in routes] == [240, 280, 285]


def test_near_copy_provider_alternative_is_dropped(fake_osrm):
    fake_osrm(
        [DIRECT, _osrm_route(_line(0.001), 240.5, 4.0)],
        detours=[_osrm_route(_line(0.4), 270, 4.8), _osrm_route(_line(-0.4), 275, 5.0)],
    )
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert [round(r.distance_miles) for r in routes] == [240, 270, 275]


def test_returns_fewer_routes_when_no_distinct_road_exists(fake_osrm):
    fake = fake_osrm([DIRECT])  # every detour request finds nothing
    routes = routing.fetch_routes(ORIGIN, DESTINATION)
    assert len(routes) == 1
    assert fake.detour_calls == len(routing.DETOUR_WAYPOINTS)


def test_no_route_at_all_is_an_upstream_error(fake_osrm):
    fake_osrm([])
    with pytest.raises(UpstreamError):
        routing.fetch_routes(ORIGIN, DESTINATION)
