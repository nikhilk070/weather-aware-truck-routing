"""Tests for great-circle distance and checkpoint sampling."""

from itertools import pairwise

import pytest

from routing.domain.geo import (
    LatLng,
    backtrack_fraction,
    corridor_points,
    detour_waypoint,
    haversine_miles,
    polyline_length_miles,
    sample_checkpoints,
    shared_road_fraction,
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


# --- Alternative-route and corridor helpers ---------------------------------


def test_detour_waypoint_is_beside_the_midpoint_on_the_requested_side():
    origin, destination = LatLng(0.0, 0.0), LatLng(0.0, 2.0)  # due east
    left = detour_waypoint(origin, destination, 0.25)
    right = detour_waypoint(origin, destination, -0.25)
    assert left.lng == pytest.approx(1.0) and right.lng == pytest.approx(1.0)
    assert left.lat == pytest.approx(0.5)  # left of eastward travel is north
    assert right.lat == pytest.approx(-0.5)


def test_detour_waypoint_can_sit_off_centre():
    via = detour_waypoint(LatLng(0.0, 0.0), LatLng(3.0, 0.0), 0.0, along=1 / 3)
    assert via.lat == pytest.approx(1.0) and via.lng == pytest.approx(0.0)


def test_shared_road_fraction_identical_and_separate_roads():
    road = _straight_line(30, 2.0)
    elsewhere = [LatLng(1.0, p.lng) for p in road]  # parallel, ~69 miles north
    assert shared_road_fraction(road, road) == pytest.approx(1.0)
    assert shared_road_fraction(road, elsewhere) == pytest.approx(0.0)


def test_shared_road_fraction_ignores_vertex_placement():
    # Same straight road, described with very different vertex counts.
    assert shared_road_fraction(_straight_line(3, 2.0), _straight_line(200, 2.0)) > 0.95


def test_backtrack_fraction_flags_an_out_and_back_spur():
    straight = _straight_line(40, 2.0)
    spur_out = [LatLng(i * 0.01, 1.0) for i in range(30)]  # 30 cells north and back
    with_spur = straight[:20] + spur_out + spur_out[::-1] + straight[20:]
    assert backtrack_fraction(straight) == 0.0
    # ~24 of ~230 cells are driven twice; real routes are rejected above 0.03.
    assert backtrack_fraction(with_spur) > 0.08


def test_backtrack_fraction_ignores_zigzag_along_a_cell_edge():
    zigzag = [LatLng(0.0 + (0.001 if i % 2 else -0.001), i * 0.02) for i in range(100)]
    assert backtrack_fraction(zigzag) == 0.0


def test_corridor_points_are_evenly_spaced_and_shared_road_sampled_once():
    road = _straight_line(100, 5.0)  # ~345 miles
    points = corridor_points([road, road], spacing_miles=10)
    assert len(points) == len(sample_checkpoints(road, 10))
    gaps = [haversine_miles(a, b) for a, b in pairwise(points[:-1])]
    assert all(g == pytest.approx(10, abs=0.5) for g in gaps)


def test_corridor_points_reject_bad_spacing():
    with pytest.raises(ValueError):
        corridor_points([_straight_line(10, 1.0)], spacing_miles=0)
