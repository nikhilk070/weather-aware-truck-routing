"""Tests for ETA interpolation, route summaries, and recommendation ranking."""

from datetime import UTC, datetime, timedelta

import pytest

from routing.domain.geo import Checkpoint, LatLng
from routing.domain.models import WeatherSample
from routing.domain.planner import build_route, eta_for, recommend

DEP = datetime(2026, 12, 17, 8, 0, tzinfo=UTC)


def test_eta_interpolates_proportionally():
    # Halfway along a 10-hour route => departure + 5h.
    eta = eta_for(DEP, cumulative_miles=50, total_miles=100, duration_seconds=36000)
    assert eta == DEP + timedelta(hours=5)


def test_eta_clamps_and_handles_zero_length():
    assert eta_for(DEP, 0, 0, 3600) == DEP
    assert eta_for(DEP, 999, 100, 3600) == DEP + timedelta(hours=1)  # clamped to 100%


def _route(index, *, winds, load_lb=0.0, seg_miles=10.0, duration=3600.0):
    """Build a route whose checkpoints each carry a fixed wind value."""
    checkpoints = [
        Checkpoint(location=LatLng(0, i), cumulative_miles=i * seg_miles, segment_miles=seg_miles)
        for i in range(len(winds))
    ]
    weather = [
        WeatherSample(time=DEP, wind_mph=w, rain_in_per_hr=0.0, snow_in_per_hr=0.0) for w in winds
    ]
    return build_route(
        index=index,
        label=f"R{index}",
        geometry=[c.location for c in checkpoints],
        distance_miles=seg_miles * len(winds),
        duration_seconds=duration,
        checkpoints=checkpoints,
        weather=weather,
        departure=DEP,
        load_lb=load_lb,
    )


def test_summary_mileage_accounting():
    # winds -> risk: 10=Low, 40=High, 50=Severe
    route = _route(0, winds=[10, 40, 50], seg_miles=10)
    s = route.summary
    assert s.low_miles == pytest.approx(10)
    assert s.high_miles == pytest.approx(10)
    assert s.severe_miles == pytest.approx(10)
    assert s.total_miles == pytest.approx(30)
    # Weighted average risk = (0 + 2 + 3) / 3.
    assert s.average_risk == pytest.approx((0 + 2 + 3) / 3)


def test_recommend_prefers_fewest_severe_miles():
    calm = _route(0, winds=[10, 10, 10])  # no severe
    stormy = _route(1, winds=[50, 50, 10])  # severe miles present
    assert recommend([stormy, calm]) == 0  # the calm route (index 0 here is stormy)
    # Re-run with explicit indices to assert on the winner's identity.
    calm = _route(5, winds=[10, 10, 10])
    stormy = _route(9, winds=[50, 50, 10])
    assert recommend([stormy, calm]) == 5


def test_recommend_breaks_ties_on_high_then_avg_then_time():
    # Equal severe (none). A has more High miles -> B wins.
    a = _route(0, winds=[40, 40, 10])  # two High
    b = _route(1, winds=[40, 10, 10])  # one High
    assert recommend([a, b]) == 1


def test_recommend_breaks_final_tie_on_travel_time():
    fast = _route(0, winds=[10, 10], duration=1800)
    slow = _route(1, winds=[10, 10], duration=7200)
    assert recommend([slow, fast]) == 0


def test_no_travel_outranks_severe_in_recommendation():
    # A route with a No-Travel checkpoint must never be preferred over a merely
    # severe one, even if it has fewer severe miles.
    impassable = _route(0, winds=[60, 10, 10])  # one No-Travel, rest calm
    severe = _route(1, winds=[50, 50, 50])  # all severe, none impassable
    assert recommend([impassable, severe]) == 1


def test_build_route_rejects_misaligned_inputs():
    cp = [Checkpoint(LatLng(0, 0), 0, 1)]
    with pytest.raises(ValueError):
        build_route(
            index=0,
            label="x",
            geometry=[LatLng(0, 0)],
            distance_miles=1,
            duration_seconds=1,
            checkpoints=cp,
            weather=[],
            departure=DEP,
            load_lb=0,
        )
