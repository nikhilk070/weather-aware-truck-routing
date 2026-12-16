"""Django settings for the Weather-Aware Truck Routing backend.

Configuration is environment-driven so the same code runs locally and on a
hosting platform.  Sensible, key-free defaults are provided for every
third-party provider so the app works out of the box.
"""

from __future__ import annotations

import os
from pathlib import Path

from django.core.management.utils import get_random_secret_key
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _bool(name: str, default: bool) -> bool:
    return os.getenv(name, str(default)).strip().lower() in {"1", "true", "yes", "on"}


def _list(name: str, default: str) -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


# --- Core -------------------------------------------------------------------
# Vercel sets VERCEL=1 in its runtime.  A deployment there is production even
# when no DJANGO_* variables were configured, so it never runs in DEBUG.
ON_VERCEL = bool(os.getenv("VERCEL"))
DEBUG = _bool("DJANGO_DEBUG", not ON_VERCEL)
# The API signs nothing (no sessions, cookies or auth), so production may use
# a per-process random key when none is configured.
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY") or (
    "dev-insecure-key-change-me" if DEBUG else get_random_secret_key()
)
ALLOWED_HOSTS = _list(
    "DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,.onrender.com,.vercel.app"
)

INSTALLED_APPS = [
    "django.contrib.contenttypes",
    "django.contrib.auth",  # provides AnonymousUser for DRF's anon throttle
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "drf_spectacular",
    "routing",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "truckrouting.urls"
WSGI_APPLICATION = "truckrouting.wsgi.application"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {"context_processors": []},
    }
]

# No application data is persisted; SQLite satisfies Django's requirement and
# keeps deployment zero-config.
DATABASES = {
    "default": {"ENGINE": "django.db.backends.sqlite3", "NAME": BASE_DIR / "db.sqlite3"}
}

# --- Static files (WhiteNoise) ---------------------------------------------
STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
}

# --- DRF --------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    # The API is public and stateless; no auth/session machinery is needed,
    # which also keeps django.contrib.auth out of INSTALLED_APPS.
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_THROTTLE_CLASSES": ["rest_framework.throttling.AnonRateThrottle"],
    "DEFAULT_THROTTLE_RATES": {"anon": os.getenv("API_RATE_LIMIT", "60/min")},
    "EXCEPTION_HANDLER": "rest_framework.views.exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Weather-Aware Truck Routing API",
    "DESCRIPTION": "Plan truck routes scored by weather risk, load weight, and travel time.",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

# --- CORS -------------------------------------------------------------------
# The React dev server and the deployed frontend origin(s).
CORS_ALLOWED_ORIGINS = _list(
    "CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
)
# This project's Vercel frontends: the production URL and its previews.
CORS_ALLOWED_ORIGIN_REGEXES = _list(
    "CORS_ALLOWED_ORIGIN_REGEXES",
    r"^https://weather-aware-truck-routing[a-z0-9-]*\.vercel\.app$",
)
CORS_ALLOW_ALL_ORIGINS = _bool("CORS_ALLOW_ALL_ORIGINS", False)

# --- Third-party providers ---------------------------------------------------
# Key-free by default (OSRM, Nominatim, Open-Meteo).  Setting a Google Maps
# Platform server key switches routing to the Routes API and place search to
# the Geocoding + Places APIs.  Weather always comes from Open-Meteo.
GOOGLE_MAPS_API_KEY = os.getenv("GOOGLE_MAPS_API_KEY", "").strip()
GOOGLE_ROUTES_URL = os.getenv(
    "GOOGLE_ROUTES_URL", "https://routes.googleapis.com/directions/v2:computeRoutes"
)
GOOGLE_GEOCODE_URL = os.getenv(
    "GOOGLE_GEOCODE_URL", "https://maps.googleapis.com/maps/api/geocode/json"
)
GOOGLE_PLACES_AUTOCOMPLETE_URL = os.getenv(
    "GOOGLE_PLACES_AUTOCOMPLETE_URL", "https://places.googleapis.com/v1/places:autocomplete"
)

GEOCODE_URL = os.getenv("GEOCODE_URL", "https://nominatim.openstreetmap.org/search")
GEOCODE_REVERSE_URL = os.getenv(
    "GEOCODE_REVERSE_URL", "https://nominatim.openstreetmap.org/reverse"
)
OSRM_URL = os.getenv("OSRM_URL", "https://router.project-osrm.org")
WEATHER_URL = os.getenv("WEATHER_URL", "https://api.open-meteo.com/v1/forecast")
HEATMAP_MAX_CELLS = int(os.getenv("HEATMAP_MAX_CELLS", "120"))

# --- Security (relaxed in DEBUG, hardened automatically in production) ------
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = _bool("SECURE_SSL_REDIRECT", True)
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_HSTS_SECONDS = 2_592_000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True
TIME_ZONE = "UTC"
LANGUAGE_CODE = "en-us"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": os.getenv("LOG_LEVEL", "INFO")},
}
