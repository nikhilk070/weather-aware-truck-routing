"""Shared HTTP client: pooled connections, retries, timeouts, tiny TTL cache.

All outbound calls to the third-party routing/geocoding/weather providers go
through here so that timeout and retry behaviour is consistent and the upstream
services are treated politely (a descriptive User-Agent, bounded retries).
"""

from __future__ import annotations

import re
import threading
import time
from typing import Any

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

DEFAULT_TIMEOUT = (5, 20)  # (connect, read) seconds
USER_AGENT = "WeatherAwareTruckRouting/1.0 (assessment project; contact: driver-app)"


class UpstreamError(RuntimeError):
    """Raised when a third-party provider fails or returns an unusable payload."""


class RateLimitedError(UpstreamError):
    """The provider refused the request because a usage quota was exhausted."""


class NoResultError(UpstreamError):
    """The provider answered, but has nothing for this request (no route, say)."""


def _build_session() -> requests.Session:
    session = requests.Session()
    retry = Retry(
        total=3,
        backoff_factor=0.4,
        # Brief server errors are worth retrying.  A 429 (quota used up) is not:
        # free tiers reset hourly, so retrying only delays a clear answer.
        status_forcelist=(500, 502, 503, 504),
        # Never sleep for a provider's Retry-After, which can be up to an hour
        # and would hang the user's request; the backoff above stays short.
        respect_retry_after_header=False,
        allowed_methods=frozenset(("GET", "POST")),
        raise_on_status=False,
    )
    adapter = HTTPAdapter(max_retries=retry, pool_connections=10, pool_maxsize=20)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/json"})
    return session


_session = _build_session()


_API_KEY_IN_TEXT = re.compile(r"(key=)[^&\s'\"]+", re.IGNORECASE)


def redact(text: str) -> str:
    """Hide API keys that appear in URLs, so error messages are safe to log."""
    return _API_KEY_IN_TEXT.sub(r"\1REDACTED", text)


def get_json(url: str, *, params: dict[str, Any] | None = None,
             headers: dict[str, str] | None = None,
             timeout: tuple[int, int] = DEFAULT_TIMEOUT) -> Any:
    """GET ``url`` and parse JSON, raising :class:`UpstreamError` on failure."""
    return _send("GET", url, params=params, headers=headers, timeout=timeout)


def post_json(url: str, *, body: dict[str, Any], headers: dict[str, str] | None = None,
              timeout: tuple[int, int] = DEFAULT_TIMEOUT) -> Any:
    """POST a JSON ``body`` to ``url`` and parse the JSON reply."""
    return _send("POST", url, json=body, headers=headers, timeout=timeout)


def _send(method: str, url: str, **kwargs: Any) -> Any:
    try:
        resp = _session.request(method, url, **kwargs)
    except requests.RequestException as exc:  # network-level failure
        raise UpstreamError(redact(f"request to {url} failed: {exc}")) from exc
    if resp.status_code == 429:
        raise RateLimitedError(redact(f"{url} rate limit reached: {resp.text[:200]}"))
    if resp.status_code >= 400:
        raise UpstreamError(
            redact(f"{url} returned HTTP {resp.status_code}: {resp.text[:200]}")
        )
    try:
        return resp.json()
    except ValueError as exc:
        raise UpstreamError(redact(f"{url} returned invalid JSON")) from exc


class TTLCache:
    """Minimal thread-safe time-to-live cache.

    Used to avoid hammering the free upstream services with identical requests
    during a session (e.g. re-planning the same corridor).  Deliberately small
    and dependency-free; swap for Redis/Django cache in a multi-process deploy.
    """

    def __init__(self, ttl_seconds: float, max_entries: int = 512) -> None:
        self._ttl = ttl_seconds
        self._max = max_entries
        self._store: dict[str, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            hit = self._store.get(key)
            if hit is None:
                return None
            expires_at, value = hit
            if expires_at < now:
                self._store.pop(key, None)
                return None
            return value

    def set(self, key: str, value: Any) -> None:
        now = time.monotonic()
        with self._lock:
            if len(self._store) >= self._max:
                # Drop the soonest-to-expire entry; cheap eviction for a small cache.
                oldest = min(self._store, key=lambda k: self._store[k][0])
                self._store.pop(oldest, None)
            self._store[key] = (now + self._ttl, value)
