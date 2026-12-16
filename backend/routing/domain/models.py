"""Immutable value objects describing a routing plan.

These dataclasses are the contract between the pure planning logic and the
serialization/API layer.  Keeping them framework-free means the planner can be
unit-tested without Django and the shapes stay easy to reason about.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime

from .geo import LatLng
from .risk import ConditionBreakdown, RiskLevel, Verdict, verdict_for


@dataclass(frozen=True)
class WeatherSample:
    """Weather at a checkpoint for its estimated arrival hour."""

    time: datetime
    wind_mph: float
    rain_in_per_hr: float
    snow_in_per_hr: float
    temperature_f: float | None = None
    available: bool = True  # False when the forecast horizon doesn't cover the ETA


@dataclass(frozen=True)
class CheckpointResult:
    index: int
    location: LatLng
    cumulative_miles: float
    segment_miles: float
    eta: datetime
    weather: WeatherSample
    risk: RiskLevel
    breakdown: ConditionBreakdown


@dataclass(frozen=True)
class RouteSummary:
    """Aggregate metrics used to rank routes.

    The ranking tuple (see :func:`routing.domain.planner.recommend`) is, in
    priority order: fewest No-Travel miles, fewest Severe miles, fewest High
    miles, lowest average risk, shortest travel time.  "No Travel" is treated
    as strictly worse than "Severe" (a route that is legally impassable for the
    load should never be recommended over one that is merely severe); the brief
    lists Severe first, and No-Travel miles sit above it.
    """

    total_miles: float
    travel_time_seconds: float
    no_travel_miles: float
    severe_miles: float
    high_miles: float
    moderate_miles: float
    low_miles: float
    average_risk: float  # mileage-weighted mean of RiskLevel values
    worst_risk: RiskLevel

    @property
    def verdict(self) -> Verdict:
        return verdict_for(
            no_travel_miles=self.no_travel_miles,
            severe_miles=self.severe_miles,
            high_miles=self.high_miles,
        )

    @property
    def ranking_key(self) -> tuple[float, float, float, float, float]:
        return (
            round(self.no_travel_miles, 3),
            round(self.severe_miles, 3),
            round(self.high_miles, 3),
            round(self.average_risk, 4),
            round(self.travel_time_seconds, 1),
        )


@dataclass(frozen=True)
class Route:
    index: int
    label: str
    geometry: list[LatLng]
    distance_miles: float
    duration_seconds: float
    checkpoints: list[CheckpointResult]
    summary: RouteSummary


@dataclass(frozen=True)
class Place:
    query: str
    label: str
    location: LatLng


@dataclass(frozen=True)
class PlaceSuggestion:
    """An autocomplete match for a partly typed place.

    Some providers (Google Places autocomplete) return text only, so the
    location is optional; the chosen label is geocoded when the trip is planned.
    """

    query: str
    label: str
    location: LatLng | None


@dataclass(frozen=True)
class HeatmapCell:
    """One corridor sample with a full 0..N hour value series.

    Shipping the whole time series to the client means the forecast slider is
    instant (pure client-side indexing, no refetch per hour).
    """

    location: LatLng
    # Parallel arrays, one entry per forecast hour offset (0..horizon).
    risk_scores: list[float]
    wind_mph: list[float]
    precip_in: list[float]


@dataclass(frozen=True)
class Heatmap:
    base_time: datetime
    horizon_hours: int
    cells: list[HeatmapCell] = field(default_factory=list)


@dataclass(frozen=True)
class DepartureOption:
    """A candidate departure time and how risky the trip would be if taken then."""

    offset_hours: int
    departure: datetime
    summary: RouteSummary


@dataclass(frozen=True)
class DepartureOptimizer:
    """Result of scanning a window of departure times for the safest one."""

    base_departure: datetime
    best_offset_hours: int
    options: list[DepartureOption]


@dataclass(frozen=True)
class Plan:
    origin: Place
    destination: Place
    departure: datetime
    load_lb: float
    sample_interval_miles: float
    routes: list[Route]
    recommended_index: int
    heatmap: Heatmap
    departure_optimizer: DepartureOptimizer | None = None
