"""Tests for great-circle distance and checkpoint sampling."""

import pytest

from routing.domain.geo import (
    LatLng,
    haversine_miles,
    polyline_length_miles,
    sample_checkpoints,
)


def test_haversine_known_distance():
    # Denver -> Salt Lake City is ~371 miles great-circle.
    denver = LatLng(39.7392, -104.9903)
    slc = LatLng(40.7608, -111.8910)
    d = haversine_miles(denver, slc)
    assert 360 < d < 385


def test_zero_distance():
    p = LatLng(40.0, -100.0)
    assert haversine_miles(p, p) == pytest.approx(0.0, abs=1e-9)


def _straight_line(n: int, length_deg: float) -> list[LatLng]:
    # A due-east line along the equator keeps the math easy to reason about.
    return [LatLng(0.0, i * length_deg / (n - 1)) for i in range(n)]


def test_segments_tile_the_full_route():
    points = _straight_line(50, 5.0)
    total = polyline_length_miles(points)
    cps = sample_checkpoints(points, interval_miles=25)
    # Segment miles must sum to the full route length (tiling, no gaps/overlap).
    assert sum(c.segment_miles for c in cps) == pytest.approx(total, rel=1e-6)


def test_origin_and_destination_always_present():
    points = _straight_line(20, 3.0)
    cps = sample_checkpoints(points, interval_miles=50)
    assert cps[0].cumulative_miles == pytest.approx(0.0)
    assert cps[-1].cumulative_miles == pytest.approx(polyline_length_miles(points), rel=1e-6)


def test_spacing_matches_interval():
    points = _straight_line(100, 10.0)
    cps = sample_checkpoints(points, interval_miles=25)
    interior_gaps = [
        cps[i + 1].cumulative_miles - cps[i].cumulative_miles for i in range(len(cps) - 2)
    ]
    # Every interior gap (except the final remainder) equals the interval.
    for gap in interior_gaps:
        assert gap == pytest.approx(25, abs=0.5)


def test_denser_interval_yields_more_checkpoints():
    points = _straight_line(100, 10.0)
    assert len(sample_checkpoints(points, 10)) > len(sample_checkpoints(points, 50))


def test_degenerate_route():
    cps = sample_checkpoints([LatLng(1.0, 1.0)], interval_miles=25)
    assert len(cps) == 1
    assert cps[0].segment_miles == 0.0


def test_invalid_interval_rejected():
    with pytest.raises(ValueError):
        sample_checkpoints(_straight_line(10, 1.0), interval_miles=0)
