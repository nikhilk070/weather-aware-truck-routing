"""Geometry helpers for sampling a route into weather checkpoints.

Pure functions only.  Coordinates follow the GeoJSON convention of
``(longitude, latitude)`` where noted, but the public sampling API returns
``LatLng`` objects to avoid ordering mistakes downstream.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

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
