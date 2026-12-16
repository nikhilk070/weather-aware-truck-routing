import { Route } from "lucide-react";
import { useState, type FormEvent } from "react";
import { reverseGeocode } from "../api";
import type { TripInput } from "../lib/trip";
import type { PlanRequest } from "../types";
import { PlaceInput } from "./PlaceInput";

interface Props {
  trip: TripInput;
  onField: (patch: Partial<TripInput>) => void;
  onSubmit: () => void;
  loading: boolean;
  recents: TripInput[];
  onPickRecent: (trip: TripInput) => void;
  onLocateError: (message: string) => void;
}

/** ISO instant -> value for <input type="datetime-local"> (local wall-clock time). */
function toLocalInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

const INTERVALS: PlanRequest["sample_interval_miles"][] = [10, 25, 50];
/** The API only plans departures inside the weather forecast's range. */
const DAY_MS = 86_400_000;
const DEPARTURE_DAYS_AGO = 2;
const DEPARTURE_DAYS_AHEAD = 10;
const departureBound = (days: number) =>
  toLocalInput(new Date(Date.now() + days * DAY_MS).toISOString());
const shortPlace = (label: string) => label.split(",")[0];

export function TripForm({
  trip,
  onField,
  onSubmit,
  loading,
  recents,
  onPickRecent,
  onLocateError,
}: Props) {
  const [locating, setLocating] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trip.origin.trim() || !trip.destination.trim() || loading) return;
    onSubmit();
  };

  const swap = () => {
    onField({ origin: trip.destination, destination: trip.origin });
  };

  const useMyLocation = () => {
    if (!("geolocation" in navigator)) {
      onLocateError("Location is not available in this browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const place = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          onField({ origin: place.label });
        } catch {
          onLocateError("Could not resolve your location. Type the origin instead.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        onLocateError("Location permission was denied. Type the origin instead.");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300_000 },
    );
  };

  return (
    <form
      className="form decision-card decision-card--trip"
      onSubmit={handleSubmit}
    >
      <div className="decision-card__meta">
        <span className="agent-label">
          <span aria-hidden><Route size={15}/></span> Route agent
        </span>
        <span className="decision-card__due">New trip</span>
      </div>
      <h2 className="decision-card__title">Plan a trip</h2>
      <p className="decision-card__note">
        Routes are scored against the forecast at arrival time.
      </p>

      <div className="route-fields">
        <span className="route-fields__rail" aria-hidden>
          <span className="route-fields__dot route-fields__dot--origin" />
          <span className="route-fields__line" />
          <span className="route-fields__dot route-fields__dot--dest" />
        </span>

        <PlaceInput
          label="Origin"
          value={trip.origin}
          onChange={(origin) => onField({ origin })}
          placeholder="City, State or address"
          onLocate={useMyLocation}
          locating={locating}
        />

        <button
          type="button"
          className="swap-btn"
          onClick={swap}
          disabled={loading}
          aria-label="Swap origin and destination"
          title="Swap origin and destination"
        >
          <svg viewBox="0 0 20 20" aria-hidden>
            <path
              d="M6 3v11M6 14 3.4 11.4M6 14l2.6-2.6M14 17V6M14 6l-2.6 2.6M14 6l2.6 2.6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>

        <PlaceInput
          label="Destination"
          value={trip.destination}
          onChange={(destination) => onField({ destination })}
          placeholder="City, State or address"
        />
      </div>

      <label className="field">
        <span className="field__label">Departure</span>
        <input
          type="datetime-local"
          value={toLocalInput(trip.departure)}
          min={departureBound(-DEPARTURE_DAYS_AGO)}
          max={departureBound(DEPARTURE_DAYS_AHEAD)}
          onChange={(e) => {
            // Browsers emit "" for an incomplete value; keep the last valid one.
            const date = new Date(e.target.value);
            if (!Number.isNaN(date.getTime())) onField({ departure: date.toISOString() });
          }}
          required
        />
        <span className="field__hint">
          Checkpoint weather is read for the estimated arrival hour.
        </span>
      </label>

      <div className="field-row">
        <label className="field">
          <span className="field__label">Load weight (lb)</span>
          <input
            type="number"
            min={0}
            max={200000}
            step={1}
            value={trip.load_lb}
            onChange={(e) => onField({ load_lb: Number(e.target.value) })}
            required
          />
          <span className="field__hint">Heavier loads raise wind risk.</span>
        </label>

        <label className="field">
          <span className="field__label">Sample every</span>
          <select
            value={trip.sample_interval_miles}
            onChange={(e) =>
              onField({
                sample_interval_miles: Number(
                  e.target.value,
                ) as PlanRequest["sample_interval_miles"],
              })
            }
          >
            {INTERVALS.map((i) => (
              <option key={i} value={i}>
                {i} miles
              </option>
            ))}
          </select>
          <span className="field__hint">Weather checkpoint spacing.</span>
        </label>
      </div>

      <button
        id="trip-submit"
        className="btn btn--black btn--wide"
        type="submit"
        disabled={loading}
        aria-live="polite"
      >
        {loading ? (
          <>
            <span className="btn__spinner" aria-hidden />
            Planning route…
          </>
        ) : (
          <>
            Find safest route
            <svg className="btn__arrow" viewBox="0 0 20 20" aria-hidden>
              <path
                d="M3 10h13M12 4.5 17.5 10 12 15.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </>
        )}
      </button>

      {recents.length > 0 && (
        <div className="recents">
          <span className="field__label">Recent trips</span>
          <div className="filter-pills">
            {recents.map((r) => (
              <button
                key={`${r.origin}|${r.destination}`}
                type="button"
                className="filter-pill"
                onClick={() => onPickRecent(r)}
                disabled={loading}
                title={`Plan ${r.origin} to ${r.destination} again`}
              >
                {shortPlace(r.origin)} → {shortPlace(r.destination)}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
