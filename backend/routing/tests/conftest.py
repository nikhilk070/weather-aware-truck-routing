"""Shared test setup."""

import pytest

from routing.services import google


@pytest.fixture(autouse=True)
def _key_free_providers(settings):
    """Run every test against the key-free providers unless it opts into Google.

    A developer's own ``GOOGLE_MAPS_API_KEY`` in ``backend/.env`` must not
    change which code path the tests exercise.
    """
    settings.GOOGLE_MAPS_API_KEY = ""
    google.resume_all()  # a Google failure in one test must not pause the next
