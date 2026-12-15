# syntax=docker/dockerfile:1
# --- Weather-Aware Truck Routing: Django API ---
FROM python:3.12-slim AS base

# Faster, quieter, no .pyc clutter; unbuffered logs for container log drivers.
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DJANGO_DEBUG=False

WORKDIR /app

# Install dependencies first so Docker caches this layer across code changes.
COPY requirements.txt .
RUN pip install --upgrade pip && pip install -r requirements.txt

COPY . .

# Collect static assets for WhiteNoise (DRF/Swagger UI).
RUN SECRET_KEY=build-time python manage.py collectstatic --noinput

# Run as a non-root user.
RUN useradd --create-home appuser && chown -R appuser /app
USER appuser

EXPOSE 8000

# Gunicorn: sensible worker/timeout defaults; overridable via env.
CMD ["sh", "-c", "gunicorn truckrouting.wsgi:application --bind 0.0.0.0:${PORT:-8000} --workers ${WEB_CONCURRENCY:-3} --timeout 60"]
