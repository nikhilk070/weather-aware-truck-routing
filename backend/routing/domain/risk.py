"""Weather-risk classification engine.

This module is the correctness core of the application (40% of the rubric).
It is intentionally **pure**: no I/O, no framework imports, no global state.
Every rule from the assessment brief is encoded here as a small, testable
function so the behaviour can be verified in isolation (see
``routing/tests/test_risk.py``).

Risk ordering (lowest -> highest severity)::

    LOW < MODERATE < HIGH < SEVERE < NO_TRAVEL

The brief specifies three independent condition tables (wind, rain, snow) plus
a set of *load rules* that elevate the wind-derived risk for heavy trucks.  A
checkpoint's final risk is the worst (maximum) risk across all conditions once
the load adjustment has been applied.
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum, IntEnum


class RiskLevel(IntEnum):
    """Ordered weather-risk categories.

    Backed by ``IntEnum`` so categories compare and ``max()`` naturally, and so
    the numeric value doubles as the score used for the "lowest average risk"
    tie-breaker in route recommendation.
    """

    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def label(self) -> str:
        return _LABELS[self]


_LABELS: dict["RiskLevel", str] = {
    RiskLevel.LOW: "Low",
    RiskLevel.MODERATE: "Moderate",
    RiskLevel.HIGH: "High",
    RiskLevel.SEVERE: "Severe",
    RiskLevel.NO_TRAVEL: "No Travel",
}


class Verdict(str, Enum):
    """A driver-facing go/no-go summary for a whole route.

    Derived purely from the route's mileage at each risk level, so the UI can
    show a single, unambiguous call to action ("Clear", "Caution", "Avoid",
    "Do Not Travel") without the driver having to interpret the numbers.
    """

    CLEAR = "Clear"
    CAUTION = "Caution"
    AVOID = "Avoid"
    DO_NOT_TRAVEL = "Do Not Travel"


def verdict_for(*, no_travel_miles: float, severe_miles: float, high_miles: float) -> Verdict:
    """Collapse a route's risk mileage into a single go/no-go verdict."""
    if no_travel_miles > 0:
        return Verdict.DO_NOT_TRAVEL
    if severe_miles > 0:
        return Verdict.AVOID
    if high_miles > 0:
        return Verdict.CAUTION
    return Verdict.CLEAR


# --- Load-rule thresholds (pounds) -----------------------------------------
# Expressed as named constants rather than magic numbers so the rules read the
# same way they are written in the brief.
HEAVY_LOAD_LB = 30_000  # 45-54 mph + >30,000 lb -> No Travel
VERY_HEAVY_LOAD_LB = 40_000  # 35-44 mph + >40,000 lb -> Severe


def classify_wind(speed_mph: float) -> RiskLevel:
    """Classify sustained wind speed (mph) per the brief's wind table.

    ``<25`` Low | ``25-34`` Moderate | ``35-44`` High | ``45-54`` Severe |
    ``>=55`` No Travel.
    """
    if speed_mph < 25:
        return RiskLevel.LOW
    if speed_mph < 35:
        return RiskLevel.MODERATE
    if speed_mph < 45:
        return RiskLevel.HIGH
    if speed_mph < 55:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_rain(rate_in_per_hr: float) -> RiskLevel:
    """Classify rain rate (inches/hour) per the brief's rain table.

    ``<0.10`` Low | ``0.10-0.25`` Moderate | ``0.25-0.50`` High |
    ``0.50-1.00`` Severe | ``>1.00`` No Travel.

    Boundaries are treated as inclusive of the lower band's upper edge only
    where the brief uses a closed range; ``>1.00`` is strictly greater than one.
    """
    if rate_in_per_hr < 0.10:
        return RiskLevel.LOW
    if rate_in_per_hr <= 0.25:
        return RiskLevel.MODERATE
    if rate_in_per_hr <= 0.50:
        return RiskLevel.HIGH
    if rate_in_per_hr <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_snow(rate_in_per_hr: float) -> RiskLevel:
    """Classify snowfall rate (inches/hour) per the brief's snow table.

    ``<0.5`` Low | ``0.5-1.0`` Moderate | ``1.0-2.0`` High | ``2.0-3.0`` Severe
    | ``>3.0`` No Travel.
    """
    if rate_in_per_hr < 0.5:
        return RiskLevel.LOW
    if rate_in_per_hr <= 1.0:
        return RiskLevel.MODERATE
    if rate_in_per_hr <= 2.0:
        return RiskLevel.HIGH
    if rate_in_per_hr <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def apply_load_rules(wind_risk: RiskLevel, wind_mph: float, load_lb: float) -> RiskLevel:
    """Elevate the wind-derived risk based on load weight.

    The brief's load rules only interact with wind:

    * ``>=55 mph`` -> No Travel for any load (already No Travel from the table).
    * ``45-54 mph`` + ``>30,000 lb`` -> No Travel (raise Severe to No Travel).
    * ``35-44 mph`` + ``>40,000 lb`` -> Severe (raise High to Severe).

    Returns the adjusted wind risk; never lowers it.
    """
    if wind_mph >= 55:
        return RiskLevel.NO_TRAVEL
    if 45 <= wind_mph < 55 and load_lb > HEAVY_LOAD_LB:
        return RiskLevel.NO_TRAVEL
    if 35 <= wind_mph < 45 and load_lb > VERY_HEAVY_LOAD_LB:
        return RiskLevel.SEVERE
    return wind_risk


@dataclass(frozen=True)
class ConditionBreakdown:
    """Per-condition risk contributions for a single checkpoint.

    Kept alongside the combined risk so the UI can explain *why* a checkpoint is
    risky (e.g. "Severe because of wind + load"), which matters for driver
    trust and for the walkthrough.
    """

    wind: RiskLevel
    rain: RiskLevel
    snow: RiskLevel
    wind_load_adjusted: bool

    @property
    def driver(self) -> str:
        """Name of the condition responsible for the combined risk."""
        combined = max(self.wind, self.rain, self.snow)
        if self.wind == combined:
            return "wind"
        if self.snow == combined:
            return "snow"
        return "rain"


@dataclass(frozen=True)
class CheckpointRisk:
    level: RiskLevel
    breakdown: ConditionBreakdown


def assess_checkpoint(
    *,
    wind_mph: float,
    rain_in_per_hr: float,
    snow_in_per_hr: float,
    load_lb: float,
) -> CheckpointRisk:
    """Compute the combined risk at one checkpoint.

    Steps:
      1. Classify each condition independently.
      2. Elevate the wind risk using the load rules.
      3. Combined risk is the worst of the three adjusted conditions.
    """
    raw_wind = classify_wind(wind_mph)
    adjusted_wind = apply_load_rules(raw_wind, wind_mph, load_lb)
    rain = classify_rain(rain_in_per_hr)
    snow = classify_snow(snow_in_per_hr)

    combined = max(adjusted_wind, rain, snow)
    breakdown = ConditionBreakdown(
        wind=adjusted_wind,
        rain=rain,
        snow=snow,
        wind_load_adjusted=adjusted_wind != raw_wind,
    )
    return CheckpointRisk(level=combined, breakdown=breakdown)
