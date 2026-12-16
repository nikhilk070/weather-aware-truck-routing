"""Deployment settings: hosts, CORS and production defaults."""

import os
import subprocess
import sys
from pathlib import Path

FRONTEND = "https://weather-aware-truck-routing-7dyx.vercel.app"
BACKEND_HOST = "weather-aware-truck-routing-pi-wine.vercel.app"
BACKEND_DIR = Path(__file__).resolve().parents[2]


def test_vercel_frontend_may_call_the_vercel_api(client):
    resp = client.get("/api/health/", HTTP_HOST=BACKEND_HOST, HTTP_ORIGIN=FRONTEND)
    assert resp.status_code == 200
    assert resp["Access-Control-Allow-Origin"] == FRONTEND


def test_other_sites_get_no_cors_permission(client):
    resp = client.get("/api/health/", HTTP_ORIGIN="https://example.com")
    assert resp.status_code == 200
    assert "Access-Control-Allow-Origin" not in resp


def _settings_under(env_updates: dict[str, str]) -> list[str]:
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in {"DJANGO_DEBUG", "DJANGO_SECRET_KEY", "VERCEL"}
    }
    env.update(env_updates, DJANGO_SETTINGS_MODULE="truckrouting.settings")
    code = (
        "import django; django.setup(); from django.conf import settings as s; "
        "print(s.DEBUG, s.SECRET_KEY.startswith('dev-'))"
    )
    out = subprocess.run(
        [sys.executable, "-c", code],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    return out.stdout.split()


def test_a_vercel_runtime_is_production_without_any_django_settings():
    assert _settings_under({"VERCEL": "1"}) == ["False", "False"]


def test_local_runs_default_to_debug():
    assert _settings_under({}) == ["True", "True"]
