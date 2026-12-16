"""Departure-time optimizer: when should the driver leave?

Pure logic. Given a route's checkpoints and a way to sample the weather at an
arbitrary time (injected as a callable), it scores the trip for a window of
candidate departure times and returns the safest one. Because the weather
sampler is injected, this is fully unit-testable with no network.

The optimizer reuses the same scoring path as the main planner
(:func:`routing.domain.planner.build_route`), so a departure's score is
computed identically to how it would be if the user picked that time directly.
"""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta

from .geo import Checkpoint
from .models import DepartureOptimizer, DepartureOption, WeatherSample
from .planner import build_route, eta_for

# A sampler maps (checkpoint_index, arrival_time) -> the weather at that point.
WeatherSampler = Callable[[int, datetime], WeatherSample]


def optimize_departure(
    *,
    checkpoints: list[Checkpoint],
    sampler: WeatherSampler,
    base_departure: datetime,
    distance_miles: float,
    duration_seconds: float,
    load_lb: float,
    offsets_hours: list[int],
) -> DepartureOptimizer:
    """Score a route across several departure offsets and pick the safest.

    Args:
        checkpoints: The route's sampled checkpoints (origin -> destination).
        sampler: ``(checkpoint_index, eta) -> WeatherSample`` for any time.
        base_departure: The user's chosen departure (offset 0).
        distance_miles, duration_seconds: The route's totals.
        load_lb: Truck load weight.
        offsets_hours: Candidate offsets from ``base_departure`` (e.g. 0..24).

    Returns:
        A :class:`DepartureOptimizer` with one option per offset and the index
        of the safest, chosen by the same ranking key used for routes (fewest
        No-Travel, then Severe, then High miles, then average risk, then -- as
        a final tiebreaker here -- the earliest departure).
    """
    options: list[DepartureOption] = []
    for offset in offsets_hours:
        departure = base_departure + timedelta(hours=offset)
        weather = [
            sampler(i, eta_for(departure, cp.cumulative_miles, distance_miles, duration_seconds))
            for i, cp in enumerate(checkpoints)
        ]
        route = build_route(
            index=0,
            label=f"+{offset}h",
            geometry=[cp.location for cp in checkpoints],
            distance_miles=distance_miles,
            duration_seconds=duration_seconds,
            checkpoints=checkpoints,
            weather=weather,
            departure=departure,
            load_lb=load_lb,
        )
        options.append(
            DepartureOption(offset_hours=offset, departure=departure, summary=route.summary)
        )

    # Safest option; ties broken toward the earliest departure (smaller offset).
    best = min(options, key=lambda o: (o.summary.ranking_key, o.offset_hours))
    return DepartureOptimizer(
        base_departure=base_departure,
        best_offset_hours=best.offset_hours,
        options=options,
    )
