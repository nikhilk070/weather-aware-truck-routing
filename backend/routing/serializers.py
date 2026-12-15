"""Request validation and response shaping for the planning API."""

from __future__ import annotations

from rest_framework import serializers

from .domain.models import (
    CheckpointResult,
    Heatmap,
    Plan,
    Route,
    RouteSummary,
    WeatherSample,
)
from .services.planner_service import ALLOWED_INTERVALS


class PlanRequestSerializer(serializers.Serializer):
    """Validates the inbound planning request."""

    origin = serializers.CharField(max_length=256, trim_whitespace=True)
    destination = serializers.CharField(max_length=256, trim_whitespace=True)
    departure = serializers.DateTimeField()
    load_lb = serializers.FloatField(min_value=0, max_value=200_000)
    sample_interval_miles = serializers.ChoiceField(
        choices=[int(i) for i in ALLOWED_INTERVALS], default=25
    )
    heatmap_hours = serializers.IntegerField(min_value=1, max_value=48, default=48)

    def validate(self, attrs: dict) -> dict:
        if attrs["origin"].strip().lower() == attrs["destination"].strip().lower():
            raise serializers.ValidationError("Origin and destination must differ.")
        return attrs


# --- Response presentation --------------------------------------------------
# Plain functions rather than DRF serializers: the domain objects are already
# clean dataclasses, so mapping them to JSON-ready dicts is the simplest,
# least error-prone path and keeps the wire format explicit.

def _weather_dict(w: WeatherSample) -> dict:
    return {
        "time": w.time.isoformat(),
        "wind_mph": round(w.wind_mph, 1),
        "rain_in_per_hr": round(w.rain_in_per_hr, 3),
        "snow_in_per_hr": round(w.snow_in_per_hr, 3),
        "temperature_f": round(w.temperature_f, 1) if w.temperature_f is not None else None,
        "available": w.available,
    }


def _checkpoint_dict(cp: CheckpointResult) -> dict:
    return {
        "index": cp.index,
        "lat": round(cp.location.lat, 6),
        "lng": round(cp.location.lng, 6),
        "cumulative_miles": round(cp.cumulative_miles, 2),
        "segment_miles": round(cp.segment_miles, 2),
        "eta": cp.eta.isoformat(),
        "weather": _weather_dict(cp.weather),
        "risk": cp.risk.label,
        "risk_level": int(cp.risk),
        "risk_driver": cp.breakdown.driver,
        "breakdown": {
            "wind": cp.breakdown.wind.label,
            "rain": cp.breakdown.rain.label,
            "snow": cp.breakdown.snow.label,
            "wind_load_adjusted": cp.breakdown.wind_load_adjusted,
        },
    }


def _summary_dict(s: RouteSummary) -> dict:
    return {
        "total_miles": round(s.total_miles, 1),
        "travel_time_seconds": round(s.travel_time_seconds),
        "travel_time_hours": round(s.travel_time_seconds / 3600, 2),
        "no_travel_miles": round(s.no_travel_miles, 1),
        "severe_miles": round(s.severe_miles, 1),
        "high_miles": round(s.high_miles, 1),
        "moderate_miles": round(s.moderate_miles, 1),
        "low_miles": round(s.low_miles, 1),
        "average_risk": round(s.average_risk, 3),
        "worst_risk": s.worst_risk.label,
    }


def _route_dict(route: Route, recommended_index: int) -> dict:
    return {
        "index": route.index,
        "label": route.label,
        "is_recommended": route.index == recommended_index,
        "distance_miles": round(route.distance_miles, 1),
        "duration_seconds": round(route.duration_seconds),
        # [lat, lng] pairs, ready for Leaflet polylines.
        "geometry": [[round(p.lat, 6), round(p.lng, 6)] for p in route.geometry],
        "summary": _summary_dict(route.summary),
        "checkpoints": [_checkpoint_dict(cp) for cp in route.checkpoints],
    }


def _heatmap_dict(h: Heatmap) -> dict:
    return {
        "base_time": h.base_time.isoformat(),
        "horizon_hours": h.horizon_hours,
        "cells": [
            {
                "lat": round(c.location.lat, 6),
                "lng": round(c.location.lng, 6),
                "risk_scores": [round(v, 2) for v in c.risk_scores],
                "wind_mph": [round(v, 1) for v in c.wind_mph],
                "precip_in": [round(v, 3) for v in c.precip_in],
            }
            for c in h.cells
        ],
    }


def serialize_plan(plan: Plan) -> dict:
    """Map a :class:`Plan` to a JSON-ready dict (the API response body)."""
    return {
        "origin": {
            "query": plan.origin.query,
            "label": plan.origin.label,
            "lat": round(plan.origin.location.lat, 6),
            "lng": round(plan.origin.location.lng, 6),
        },
        "destination": {
            "query": plan.destination.query,
            "label": plan.destination.label,
            "lat": round(plan.destination.location.lat, 6),
            "lng": round(plan.destination.location.lng, 6),
        },
        "departure": plan.departure.isoformat(),
        "load_lb": plan.load_lb,
        "sample_interval_miles": plan.sample_interval_miles,
        "recommended_index": plan.recommended_index,
        "routes": [_route_dict(r, plan.recommended_index) for r in plan.routes],
        "heatmap": _heatmap_dict(plan.heatmap),
    }
