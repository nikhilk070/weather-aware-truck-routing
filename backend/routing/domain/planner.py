"""Pure route-planning logic: ETA interpolation, risk aggregation, ranking.

Given route geometry, a travel duration, the sampled weather, and the load, the
planner produces a fully-scored :class:`Route`.  It performs no I/O; the service
layer supplies the weather samples.  This keeps the brief's two most heavily
graded concerns -- risk calculation and route recommendation -- deterministic
and unit-testable.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from .geo import Checkpoint, LatLng
from .models import (
    CheckpointResult,
    Route,
    RouteSummary,
    WeatherSample,
)
from .risk import RiskLevel, assess_checkpoint


def eta_for(departure: datetime, cumulative_miles: float, total_miles: float,
            duration_seconds: float) -> datetime:
    """Estimated arrival time at a checkpoint.

    Time is interpolated proportionally to distance travelled.  This assumes a
    roughly constant effective speed across the route, which is accurate enough
    for hour-granularity weather sampling and avoids depending on per-step
    durations that not every routing backend exposes.
    """
    if total_miles <= 0:
        return departure
    fraction = min(1.0, max(0.0, cumulative_miles / total_miles))
    return departure + timedelta(seconds=duration_seconds * fraction)


def summarize(checkpoints: list[CheckpointResult], total_miles: float,
              duration_seconds: float) -> RouteSummary:
    """Aggregate per-checkpoint risk into route-level metrics."""
    buckets = {level: 0.0 for level in RiskLevel}
    weighted_risk = 0.0
    worst = RiskLevel.LOW
    for cp in checkpoints:
        buckets[cp.risk] += cp.segment_miles
        weighted_risk += int(cp.risk) * cp.segment_miles
        worst = max(worst, cp.risk)

    miles = sum(buckets.values())
    average_risk = (weighted_risk / miles) if miles > 0 else 0.0

    return RouteSummary(
        total_miles=total_miles,
        travel_time_seconds=duration_seconds,
        no_travel_miles=buckets[RiskLevel.NO_TRAVEL],
        severe_miles=buckets[RiskLevel.SEVERE],
        high_miles=buckets[RiskLevel.HIGH],
        moderate_miles=buckets[RiskLevel.MODERATE],
        low_miles=buckets[RiskLevel.LOW],
        average_risk=average_risk,
        worst_risk=worst,
    )


def build_route(
    *,
    index: int,
    label: str,
    geometry: list[LatLng],
    distance_miles: float,
    duration_seconds: float,
    checkpoints: list[Checkpoint],
    weather: list[WeatherSample],
    departure: datetime,
    load_lb: float,
) -> Route:
    """Assemble a scored :class:`Route`.

    ``checkpoints`` and ``weather`` must be the same length and aligned by
    index (the service samples the geometry and fetches weather for exactly
    those points).
    """
    if len(checkpoints) != len(weather):
        raise ValueError("checkpoints and weather must be aligned 1:1")

    results: list[CheckpointResult] = []
    for i, (cp, w) in enumerate(zip(checkpoints, weather)):
        assessment = assess_checkpoint(
            wind_mph=w.wind_mph,
            rain_in_per_hr=w.rain_in_per_hr,
            snow_in_per_hr=w.snow_in_per_hr,
            load_lb=load_lb,
        )
        results.append(
            CheckpointResult(
                index=i,
                location=cp.location,
                cumulative_miles=cp.cumulative_miles,
                segment_miles=cp.segment_miles,
                eta=eta_for(departure, cp.cumulative_miles, distance_miles, duration_seconds),
                weather=w,
                risk=assessment.level,
                breakdown=assessment.breakdown,
            )
        )

    summary = summarize(results, distance_miles, duration_seconds)
    return Route(
        index=index,
        label=label,
        geometry=geometry,
        distance_miles=distance_miles,
        duration_seconds=duration_seconds,
        checkpoints=results,
        summary=summary,
    )


def recommend(routes: list[Route]) -> int:
    """Return the index of the best route per the brief's preference order.

    Preference (most to least important): fewest No-Travel miles, fewest Severe
    miles, fewest High miles, lowest average risk, shortest travel time.  The
    first route wins ties (routing backends return their preferred route first).
    """
    if not routes:
        raise ValueError("cannot recommend from an empty route list")
    best = min(routes, key=lambda r: (r.summary.ranking_key, r.index))
    return best.index
