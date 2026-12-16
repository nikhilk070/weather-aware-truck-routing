"""Geometry helpers for sampling a route into weather checkpoints.

Pure functions only.  Coordinates follow the GeoJSON convention of
``(longitude, latitude)`` where noted, but the public sampling API returns
``LatLng`` objects to avoid ordering mistakes downstream.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from itertools import pairwise

EARTH_RADIUS_MILES = 3958.7613


@dataclass(frozen=True)
class LatLng:
    lat: float
    lng: float


@dataclass(frozen=True)
class Checkpoint:
    """A point along the route at which weather is sampled.

    ``segment_miles`` is the length of road this checkpoint is responsible for
    (used for "Severe miles"/"High miles" accounting).  ``cumulative_miles`` is
    the distance from the origin, used to interpolate the ETA.
    """

    location: LatLng
    cumulative_miles: float
    segment_miles: float


def haversine_miles(a: LatLng, b: LatLng) -> float:
    """Great-circle distance between two points, in statute miles."""
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    dlat = lat2 - lat1
    dlng = math.radians(b.lng - a.lng)
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * math.asin(math.sqrt(h))


def polyline_length_miles(points: list[LatLng]) -> float:
    return sum(haversine_miles(points[i], points[i + 1]) for i in range(len(points) - 1))


def _interpolate(a: LatLng, b: LatLng, frac: float) -> LatLng:
    """Linear interpolation between two points (fine at checkpoint spacing)."""
    return LatLng(lat=a.lat + (b.lat - a.lat) * frac, lng=a.lng + (b.lng - a.lng) * frac)


def sample_checkpoints(points: list[LatLng], interval_miles: float) -> list[Checkpoint]:
    """Place checkpoints every ``interval_miles`` along a polyline.

    The origin is always the first checkpoint; the destination is always the
    last.  Interior checkpoints are spaced ``interval_miles`` apart, measured
    along the road (cumulative great-circle distance over the geometry
    vertices).  Each checkpoint owns the half-interval on either side of it for
    mileage accounting, so the per-checkpoint ``segment_miles`` sum to the full
    route length.

    Args:
        points: Ordered route geometry as ``LatLng`` (origin -> destination).
        interval_miles: Desired spacing (one of 10/25/50 in the brief).

    Returns:
        Checkpoints ordered from origin to destination.  A degenerate route
        (fewer than two distinct points) yields a single checkpoint.
    """
    if interval_miles <= 0:
        raise ValueError("interval_miles must be positive")
    if len(points) < 2:
        return [Checkpoint(location=points[0], cumulative_miles=0.0, segment_miles=0.0)]

    total = polyline_length_miles(points)
    if total == 0:
        return [Checkpoint(location=points[0], cumulative_miles=0.0, segment_miles=0.0)]

    # Target cumulative distances at which to drop a checkpoint.
    targets: list[float] = [0.0]
    d = interval_miles
    while d < total:
        targets.append(d)
        d += interval_miles
    targets.append(total)  # ensure destination is included

    locations: list[LatLng] = []
    cumulatives: list[float] = []
    ti = 0
    walked = 0.0
    for i in range(len(points) - 1):
        seg_len = haversine_miles(points[i], points[i + 1])
        seg_start = walked
        seg_end = walked + seg_len
        # Emit every target that falls within this segment.
        while ti < len(targets) and targets[ti] <= seg_end + 1e-9:
            t = targets[ti]
            frac = 0.0 if seg_len == 0 else max(0.0, min(1.0, (t - seg_start) / seg_len))
            locations.append(_interpolate(points[i], points[i + 1], frac))
            cumulatives.append(t)
            ti += 1
        walked = seg_end

    # Any remaining targets (floating-point drift at the end) snap to the last point.
    while ti < len(targets):
        locations.append(points[-1])
        cumulatives.append(targets[ti])
        ti += 1

    # Assign each checkpoint the half-interval around it so segments tile the route.
    checkpoints: list[Checkpoint] = []
    n = len(cumulatives)
    for i in range(n):
        prev_mid = (cumulatives[i - 1] + cumulatives[i]) / 2 if i > 0 else cumulatives[0]
        next_mid = (cumulatives[i] + cumulatives[i + 1]) / 2 if i < n - 1 else cumulatives[-1]
        checkpoints.append(
            Checkpoint(
                location=locations[i],
                cumulative_miles=cumulatives[i],
                segment_miles=max(0.0, next_mid - prev_mid),
            )
        )
    return checkpoints


# --- Alternative routes ------------------------------------------------------
# Routing providers do not always return three distinct roads.  These helpers
# let the service ask for extra routes through a point beside the trip and
# judge whether a candidate is a genuinely different, sensible road.

_CELL_DEGREES = 0.01  # ~1 km grid used to compare roads
_MIN_LOOP_CELLS = 6  # a return to a cell after more cells than this is doubling back


def detour_waypoint(
    origin: LatLng, destination: LatLng, offset_fraction: float, along: float = 0.5
) -> LatLng:
    """A point beside the trip, perpendicular to its straight line.

    ``along`` places the foot of the perpendicular (0 = origin, 0.5 = midpoint,
    1 = destination).  ``offset_fraction`` is the distance from the line as a
    share of the origin-destination distance; positive values lie to the left
    of the direction of travel, negative to the right.  Uses a local flat-earth
    approximation, which is plenty for picking a point for the router to pass near.
    """
    mid_lat = origin.lat + (destination.lat - origin.lat) * along
    mid_lng = origin.lng + (destination.lng - origin.lng) * along
    lng_scale = math.cos(math.radians(mid_lat))
    # Direction of travel in "degrees of latitude" units, so x and y are comparable.
    dx = (destination.lng - origin.lng) * lng_scale
    dy = destination.lat - origin.lat
    # Rotate 90 degrees counter-clockwise for the left-hand perpendicular.
    return LatLng(
        lat=mid_lat + dx * offset_fraction,
        lng=mid_lng - dy * offset_fraction / lng_scale,
    )


def _cell_path(points: list[LatLng]) -> list[tuple[int, int]]:
    """Grid cells a polyline passes through, in order, without repeats in a row.

    Long straight segments are walked in sub-cell steps so that two roads are
    compared by where they go, not by where their vertices happen to fall.
    """
    path: list[tuple[int, int]] = []

    def visit(lat: float, lng: float) -> None:
        cell = (math.floor(lat / _CELL_DEGREES), math.floor(lng / _CELL_DEGREES))
        if not path or path[-1] != cell:
            path.append(cell)

    for a, b in pairwise(points):
        steps = max(1, math.ceil(max(abs(b.lat - a.lat), abs(b.lng - a.lng)) / (_CELL_DEGREES / 2)))
        for s in range(steps):
            f = s / steps
            visit(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f)
    if points:
        visit(points[-1].lat, points[-1].lng)
    return path


def shared_road_fraction(candidate: list[LatLng], existing: list[LatLng]) -> float:
    """Share of ``candidate``'s road (by ~1 km cell) that ``existing`` also uses."""
    mine = set(_cell_path(candidate))
    if not mine:
        return 1.0
    return len(mine & set(_cell_path(existing))) / len(mine)


def backtrack_fraction(points: list[LatLng]) -> float:
    """Share of a route's cells that it re-enters after leaving them.

    A route forced through a waypoint on a dead-end road drives in and back out
    the same way; that doubling-back shows up as revisited cells.  Returning to
    a cell within a few cells (a road zig-zagging along a cell edge) is ignored.
    """
    path = _cell_path(points)
    if not path:
        return 0.0
    last_seen: dict[tuple[int, int], int] = {}
    revisited: set[tuple[int, int]] = set()
    for i, cell in enumerate(path):
        previous = last_seen.get(cell)
        if previous is not None and i - previous > _MIN_LOOP_CELLS:
            revisited.add(cell)
        last_seen[cell] = i
    return len(revisited) / len(last_seen)


def corridor_points(polylines: list[list[LatLng]], spacing_miles: float) -> list[LatLng]:
    """Evenly spaced points along every polyline, for the weather heatmap.

    Points closer than half a spacing to one already taken are skipped, so road
    shared by several routes is sampled once.
    """
    if spacing_miles <= 0:
        raise ValueError("spacing_miles must be positive")
    min_gap = spacing_miles / 2
    taken: list[LatLng] = []
    for line in polylines:
        if not line:
            continue
        for cp in sample_checkpoints(line, spacing_miles):
            p = cp.location
            if all(haversine_miles(p, q) >= min_gap for q in taken):
                taken.append(p)
    return taken
