"""HTTP endpoints for the routing API."""

from __future__ import annotations

import logging
from datetime import timezone

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response

from .serializers import PlanRequestSerializer, serialize_plan
from .services.http import UpstreamError
from .services.planner_service import create_plan

logger = logging.getLogger(__name__)


@api_view(["GET"])
def health(_request: Request) -> Response:
    """Liveness probe for the hosting platform."""
    return Response({"status": "ok"})


@api_view(["POST"])
def plan(request: Request) -> Response:
    """Plan weather-aware routes.

    Request body::

        {
          "origin": "Denver, CO",
          "destination": "Salt Lake City, UT",
          "departure": "2026-12-17T08:00:00Z",
          "load_lb": 42000,
          "sample_interval_miles": 25,
          "heatmap_hours": 48
        }

    Returns the three scored routes, the recommended index, and the corridor
    heatmap cube.
    """
    request_serializer = PlanRequestSerializer(data=request.data)
    request_serializer.is_valid(raise_exception=True)
    data = request_serializer.validated_data

    departure = data["departure"]
    if departure.tzinfo is None:
        departure = departure.replace(tzinfo=timezone.utc)

    try:
        result = create_plan(
            origin_query=data["origin"],
            destination_query=data["destination"],
            departure=departure,
            load_lb=data["load_lb"],
            sample_interval_miles=float(data["sample_interval_miles"]),
            heatmap_hours=data["heatmap_hours"],
        )
    except UpstreamError as exc:
        logger.warning("Upstream provider error while planning: %s", exc)
        return Response(
            {"error": "upstream_unavailable", "detail": str(exc)},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except ValueError as exc:
        return Response(
            {"error": "invalid_request", "detail": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )

    return Response(serialize_plan(result))
