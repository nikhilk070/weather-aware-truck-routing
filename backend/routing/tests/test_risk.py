"""Exhaustive tests for the risk engine -- the brief's correctness core.

Every threshold boundary and every load rule from the assessment is pinned here
so a regression in the grading logic fails loudly.
"""

import pytest

from routing.domain.risk import (
    RiskLevel,
    Verdict,
    apply_load_rules,
    assess_checkpoint,
    classify_rain,
    classify_snow,
    classify_wind,
    verdict_for,
)

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)


class TestWind:
    @pytest.mark.parametrize(
        "mph,expected",
        [
            (0, L),
            (24.9, L),
            (25, M),
            (34, M),
            (34.9, M),
            (35, H),
            (44, H),
            (44.9, H),
            (45, S),
            (54, S),
            (54.9, S),
            (55, N),
            (80, N),
        ],
    )
    def test_boundaries(self, mph, expected):
        assert classify_wind(mph) == expected


class TestRain:
    @pytest.mark.parametrize(
        "rate,expected",
        [
            (0.0, L),
            (0.09, L),
            (0.10, M),
            (0.25, M),
            (0.2501, H),
            (0.50, H),
            (0.5001, S),
            (1.00, S),
            (1.0001, N),
            (5.0, N),
        ],
    )
    def test_boundaries(self, rate, expected):
        assert classify_rain(rate) == expected


class TestSnow:
    @pytest.mark.parametrize(
        "rate,expected",
        [
            (0.0, L),
            (0.49, L),
            (0.5, M),
            (1.0, M),
            (1.0001, H),
            (2.0, H),
            (2.0001, S),
            (3.0, S),
            (3.0001, N),
            (6.0, N),
        ],
    )
    def test_boundaries(self, rate, expected):
        assert classify_snow(rate) == expected


class TestLoadRules:
    def test_hurricane_wind_is_no_travel_for_any_load(self):
        assert apply_load_rules(classify_wind(55), 55, 0) == N
        assert apply_load_rules(classify_wind(60), 60, 80_000) == N

    def test_severe_wind_plus_heavy_load_becomes_no_travel(self):
        # 45-54 mph is Severe from the table; >30,000 lb pushes it to No Travel.
        assert apply_load_rules(classify_wind(50), 50, 30_001) == N
        # Exactly at the threshold (not greater) stays Severe.
        assert apply_load_rules(classify_wind(50), 50, 30_000) == S

    def test_high_wind_plus_very_heavy_load_becomes_severe(self):
        # 35-44 mph is High from the table; >40,000 lb pushes it to Severe.
        assert apply_load_rules(classify_wind(40), 40, 40_001) == S
        assert apply_load_rules(classify_wind(40), 40, 40_000) == H

    def test_light_load_leaves_wind_risk_untouched(self):
        assert apply_load_rules(classify_wind(40), 40, 10_000) == H
        assert apply_load_rules(classify_wind(50), 50, 10_000) == S

    def test_load_rules_never_apply_below_high_wind(self):
        # Moderate/low wind is unaffected regardless of load.
        assert apply_load_rules(classify_wind(30), 30, 100_000) == M
        assert apply_load_rules(classify_wind(10), 10, 100_000) == L


class TestCombinedCheckpoint:
    def test_worst_condition_dominates(self):
        r = assess_checkpoint(wind_mph=10, rain_in_per_hr=0.0, snow_in_per_hr=2.5, load_lb=5_000)
        assert r.level == S  # snow 2.0-3.0 => Severe
        assert r.breakdown.driver == "snow"

    def test_load_elevation_can_make_wind_the_driver(self):
        r = assess_checkpoint(wind_mph=50, rain_in_per_hr=0.0, snow_in_per_hr=0.0, load_lb=35_000)
        assert r.level == N
        assert r.breakdown.driver == "wind"
        assert r.breakdown.wind_load_adjusted is True

    def test_calm_conditions_are_low(self):
        r = assess_checkpoint(wind_mph=5, rain_in_per_hr=0.0, snow_in_per_hr=0.0, load_lb=20_000)
        assert r.level == L
        assert r.breakdown.wind_load_adjusted is False

    def test_rain_and_wind_tie_picks_consistently(self):
        # Wind High (35-44) and rain High (0.25-0.50) both => High; wind is driver.
        r = assess_checkpoint(wind_mph=40, rain_in_per_hr=0.4, snow_in_per_hr=0.0, load_lb=0)
        assert r.level == H
        assert r.breakdown.driver == "wind"


class TestVerdict:
    def test_clear_when_no_elevated_miles(self):
        assert verdict_for(no_travel_miles=0, severe_miles=0, high_miles=0) == Verdict.CLEAR

    def test_caution_on_any_high_miles(self):
        assert verdict_for(no_travel_miles=0, severe_miles=0, high_miles=5) == Verdict.CAUTION

    def test_avoid_on_any_severe_miles(self):
        assert verdict_for(no_travel_miles=0, severe_miles=1, high_miles=50) == Verdict.AVOID

    def test_do_not_travel_dominates(self):
        assert (
            verdict_for(no_travel_miles=0.5, severe_miles=99, high_miles=99)
            == Verdict.DO_NOT_TRAVEL
        )
