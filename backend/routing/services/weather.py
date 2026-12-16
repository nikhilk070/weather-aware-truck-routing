"""Weather: hourly wind / rain / snow for checkpoints and the corridor heatmap.

Default provider is **Open-Meteo** (no API key).  Open-Meteo accepts
comma-separated coordinates, so an entire route's worth of checkpoints -- and
the whole heatmap grid -- is fetched in a handful of batched calls rather than
one call per point.  Units are requested directly in the brief's units to avoid
lossy conversions: ``precipitation_unit=inch`` returns rain *and snowfall* in
inches (verified against the API -- the same flag converts both), and
``wind_speed_unit=mph`` returns wind in mph.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from django.conf import settings

from ..domain.geo import LatLng
from ..domain.models import Heatmap, HeatmapCell, WeatherSample
from ..domain.risk import assess_checkpoint
from .http import TTLCache, UpstreamError, get_json

_MAX_LOCATIONS_PER_CALL = 100
# Hourly series per (location, time window).  Re-planning the same trip, or a
# second route over shared road, reuses them instead of spending the free
# tier's hourly quota (Open-Meteo counts every location in a request).
# Forecasts update hourly, so a short TTL keeps answers fresh.
_series_cache = TTLCache(ttl_seconds=15 * 60, max_entries=4096)
_HOURLY_VARS = "wind_speed_10m,rain,snowfall,temperature_2m"


def _chunks(items: list, size: int):
    for i in range(0, len(items), size):
        yield items[i : i + size]


def _parse_hour(value: str) -> datetime:
    # Open-Meteo returns naive ISO strings in the requested timezone (UTC here).
    return datetime.fromisoformat(value).replace(tzinfo=UTC)


def _fetch_hourly(locations: list[LatLng], start: datetime, end: datetime) -> list[dict]:
    """Fetch hourly weather for every location over ``[start, end]`` (UTC).

    Returns one normalised dict per location (aligned by index) with keys:
    ``time`` (list[datetime]) and parallel float arrays for each variable.
    """
    start = start.astimezone(UTC)
    end = end.astimezone(UTC)
    window = f"{start:%Y-%m-%dT%H}/{end:%Y-%m-%dT%H}"
    keys = [f"{p.lat:.4f},{p.lng:.4f}@{window}" for p in locations]
    results: list[dict | None] = [_series_cache.get(k) for k in keys]
    missing = [i for i, series in enumerate(results) if series is None]

    for batch in _chunks(missing, _MAX_LOCATIONS_PER_CALL):
        params = {
            "latitude": ",".join(f"{locations[i].lat:.5f}" for i in batch),
            "longitude": ",".join(f"{locations[i].lng:.5f}" for i in batch),
            "hourly": _HOURLY_VARS,
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "temperature_unit": "fahrenheit",
            "timezone": "UTC",
            "start_hour": start.strftime("%Y-%m-%dT%H:00"),
            "end_hour": end.strftime("%Y-%m-%dT%H:00"),
        }
        data = get_json(settings.WEATHER_URL, params=params)
        # Open-Meteo returns a list for multiple coordinates, a single object for one.
        entries = data if isinstance(data, list) else [data]
        if len(entries) != len(batch):
            raise UpstreamError("weather provider returned an unexpected number of series")
        for i, entry in zip(batch, entries, strict=True):
            hourly = entry.get("hourly") or {}
            series = {
                "time": [_parse_hour(t) for t in hourly.get("time", [])],
                "wind": [float(x or 0.0) for x in hourly.get("wind_speed_10m", [])],
                "rain": [float(x or 0.0) for x in hourly.get("rain", [])],
                # Already inches because precipitation_unit=inch (see module docstring).
                "snow": [float(x or 0.0) for x in hourly.get("snowfall", [])],
                "temp": [
                    float(x) if x is not None else None for x in hourly.get("temperature_2m", [])
                ],
            }
            results[i] = series
            _series_cache.set(keys[i], series)

    # Every slot is now filled (cached or fetched); a short batch raised above.
    return [series for series in results if series is not None]


def _nearest_index(times: list[datetime], target: datetime) -> int | None:
    if not times:
        return None
    return min(range(len(times)), key=lambda i: abs((times[i] - target).total_seconds()))


def fetch_checkpoint_weather(points: list[LatLng], etas: list[datetime]) -> list[WeatherSample]:
    """Weather at each checkpoint for its estimated arrival hour.

    ``points`` and ``etas`` are aligned 1:1.  For each checkpoint the hourly
    forecast slot nearest its ETA is selected.
    """
    if not points:
        return []
    if len(points) != len(etas):
        raise ValueError("points and etas must be aligned 1:1")

    start = min(etas) - timedelta(hours=1)
    end = max(etas) + timedelta(hours=1)
    series = _fetch_hourly(points, start, end)

    samples: list[WeatherSample] = []
    for s, eta in zip(series, etas, strict=True):
        idx = _nearest_index(s["time"], eta)
        if idx is None:
            samples.append(
                WeatherSample(
                    time=eta,
                    wind_mph=0.0,
                    rain_in_per_hr=0.0,
                    snow_in_per_hr=0.0,
                    temperature_f=None,
                    available=False,
                )
            )
            continue
        samples.append(
            WeatherSample(
                time=s["time"][idx],
                wind_mph=s["wind"][idx] if idx < len(s["wind"]) else 0.0,
                rain_in_per_hr=s["rain"][idx] if idx < len(s["rain"]) else 0.0,
                snow_in_per_hr=s["snow"][idx] if idx < len(s["snow"]) else 0.0,
                temperature_f=s["temp"][idx] if idx < len(s["temp"]) else None,
                available=True,
            )
        )
    return samples


def build_weather_sampler(points: list[LatLng], start: datetime, end: datetime):
    """Fetch an hourly series per point once and return a reusable sampler.

    The returned callable ``(checkpoint_index, eta) -> WeatherSample`` is what
    the departure optimizer needs: it can score many candidate departure times
    without any further network calls, because the whole window is in memory.
    """
    series = _fetch_hourly(points, start, end)

    def sampler(index: int, eta: datetime) -> WeatherSample:
        s = series[index]
        i = _nearest_index(s["time"], eta)
        if i is None:
            return WeatherSample(
                time=eta,
                wind_mph=0.0,
                rain_in_per_hr=0.0,
                snow_in_per_hr=0.0,
                temperature_f=None,
                available=False,
            )
        return WeatherSample(
            time=s["time"][i],
            wind_mph=s["wind"][i] if i < len(s["wind"]) else 0.0,
            rain_in_per_hr=s["rain"][i] if i < len(s["rain"]) else 0.0,
            snow_in_per_hr=s["snow"][i] if i < len(s["snow"]) else 0.0,
            temperature_f=s["temp"][i] if i < len(s["temp"]) else None,
            available=True,
        )

    return sampler


def fetch_corridor_heatmap(
    points: list[LatLng], base_time: datetime, horizon_hours: int = 48
) -> Heatmap:
    """Build a 0..``horizon_hours`` weather cube over the corridor.

    Each cell carries the full hourly series so the client's forecast slider is
    instant.  Risk scores use a load-agnostic assessment (ambient conditions)
    because the heatmap depicts the weather field, not a specific truck.
    """
    if not points:
        return Heatmap(base_time=base_time, horizon_hours=horizon_hours, cells=[])

    base = base_time.astimezone(UTC).replace(minute=0, second=0, microsecond=0)
    end = base + timedelta(hours=horizon_hours)
    series = _fetch_hourly(points, base, end)

    hour_axis = [base + timedelta(hours=h) for h in range(horizon_hours + 1)]
    cells: list[HeatmapCell] = []
    for point, s in zip(points, series, strict=True):
        index_by_time = {t: i for i, t in enumerate(s["time"])}
        risk_scores: list[float] = []
        wind_series: list[float] = []
        precip_series: list[float] = []
        for hour in hour_axis:
            i = index_by_time.get(hour)
            if i is None:
                risk_scores.append(0.0)
                wind_series.append(0.0)
                precip_series.append(0.0)
                continue
            wind = s["wind"][i]
            rain = s["rain"][i]
            snow = s["snow"][i]
            assessment = assess_checkpoint(
                wind_mph=wind, rain_in_per_hr=rain, snow_in_per_hr=snow, load_lb=0.0
            )
            risk_scores.append(float(int(assessment.level)))
            wind_series.append(wind)
            precip_series.append(rain + snow)
        cells.append(
            HeatmapCell(
                location=point,
                risk_scores=risk_scores,
                wind_mph=wind_series,
                precip_in=precip_series,
            )
        )

    return Heatmap(base_time=base, horizon_hours=horizon_hours, cells=cells)
