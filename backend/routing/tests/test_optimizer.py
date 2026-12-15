"""Tests for the departure-time optimizer (pure, injected weather sampler)."""

from datetime import datetime, timezone

from routing.domain.geo import Checkpoint, LatLng
from routing.domain.models import WeatherSample
from routing.domain.optimizer import optimize_departure

DEP = datetime(2026, 12, 17, 6, 0, tzinfo=timezone.utc)


def _checkpoints(n: int, seg_miles: float = 10.0) -> list[Checkpoint]:
    return [
        Checkpoint(location=LatLng(0, i), cumulative_miles=i * seg_miles, segment_miles=seg_miles)
        for i in range(n)
    ]


def _calm(_i: int, _eta: datetime) -> WeatherSample:
    return WeatherSample(time=_eta, wind_mph=5, rain_in_per_hr=0.0, snow_in_per_hr=0.0)


def test_prefers_a_departure_that_avoids_a_storm_window():
    # A severe wind storm hits only between 08:00 and 10:00 UTC. Leaving at the
    # base time (06:00) drives into it; leaving later (or the window clears)
    # should score better.
    def sampler(_i: int, eta: datetime) -> WeatherSample:
        storm = datetime(2026, 12, 17, 8, 0, tzinfo=timezone.utc) <= eta < datetime(
            2026, 12, 17, 10, 0, tzinfo=timezone.utc
        )
        return WeatherSample(
            time=eta,
            wind_mph=50 if storm else 5,  # 50 mph => Severe
            rain_in_per_hr=0.0,
            snow_in_per_hr=0.0,
        )

    checkpoints = _checkpoints(5)  # 40 miles; ~instant for this synthetic test
    result = optimize_departure(
        checkpoints=checkpoints,
        sampler=sampler,
        base_departure=DEP,
        distance_miles=40,
        duration_seconds=3600,  # 1 hour trip
        load_lb=1000,
        offsets_hours=list(range(0, 13)),
    )

    assert len(result.options) == 13
    best = next(o for o in result.options if o.offset_hours == result.best_offset_hours)
    assert best.summary.severe_miles == 0  # the chosen departure avoids the storm


def test_all_calm_picks_earliest_departure():
    result = optimize_departure(
        checkpoints=_checkpoints(4),
        sampler=_calm,
        base_departure=DEP,
        distance_miles=30,
        duration_seconds=1800,
        load_lb=1000,
        offsets_hours=[0, 1, 2, 3],
    )
    # No risk anywhere -> tie broken toward leaving now.
    assert result.best_offset_hours == 0


def test_options_cover_requested_offsets_in_order():
    result = optimize_departure(
        checkpoints=_checkpoints(3),
        sampler=_calm,
        base_departure=DEP,
        distance_miles=20,
        duration_seconds=1200,
        load_lb=0,
        offsets_hours=[0, 2, 4, 6],
    )
    assert [o.offset_hours for o in result.options] == [0, 2, 4, 6]
    assert all(o.departure.tzinfo is not None for o in result.options)
