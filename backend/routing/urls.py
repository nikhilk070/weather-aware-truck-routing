from django.urls import path

from . import views

urlpatterns = [
    path("health/", views.health, name="health"),
    path("plan/", views.plan, name="plan"),
    path("geocode/", views.geocode_suggest, name="geocode-suggest"),
    path("reverse/", views.reverse_geocode, name="reverse-geocode"),
]
