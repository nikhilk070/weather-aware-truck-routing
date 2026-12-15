import { useState, type FormEvent } from "react";
import { reverseGeocode } from "../api";
import type { TripInput } from "../lib/trip";
import { useUnits } from "../lib/units";
import type { PlanRequest } from "../types";
import { PlaceInput } from "./PlaceInput";

interface Props {
  trip: TripInput;
  onField: (patch: Partial<TripInput>) => void;
  onSubmit: () => void;
  loading: boolean;
  recents: TripInput[];
  onPickRecent: (t: TripInput) => void;
}

const INTERVALS: PlanRequest["sample_interval_miles"][] = [10, 25, 50];

/** ISO <-> value for <input type="datetime-local"> (local wall-clock time). */
function isoToLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

export function TripForm({ trip, onField, onSubmit, loading, recents, onPickRecent }: Props) {
  const units = useUnits();
  const [locating, setLocating] = useState(false);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!trip.origin.trim() || !trip.destination.trim() || loading) return;
    onSubmit();
  };

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const place = await reverseGeocode(pos.coords.latitude, pos.coords.longitude);
          onField({ origin: place.label });
        } catch {
          /* ignore — keep whatever the user typed */
        } finally {
          setLocating(false);
        }
      },
      () => setLocating(false),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  };

  return (
    <form className="form card" onSubmit={handleSubmit}>
      <h2 className="card__title">Plan a trip</h2>

      <PlaceInput
        label="Origin"
        value={trip.origin}
        onChange={(v) => onField({ origin: v })}
        placeholder="City, State or address"
        rightSlot={
          <button
            type="button"
            className="iconbtn"
            onClick={useMyLocation}
            disabled={locating}
            title="Use my location"
            aria-label="Use my location"
          >
            {locating ? "…" : "📍"}
          </button>
        }
      />

      <PlaceInput
        label="Destination"
        value={trip.destination}
        onChange={(v) => onField({ destination: v })}
        placeholder="City, State or address"
      />

      <label className="field">
        <span>Departure</span>
        <input
          type="datetime-local"
          value={isoToLocal(trip.departure)}
          onChange={(e) => onField({ departure: new Date(e.target.value).toISOString() })}
          required
        />
      </label>

      <div className="field-row">
        <label className="field">
          <span>Load weight ({units.weight})</span>
          <input
            type="number"
            min={0}
            max={200000}
            step={1000}
            value={trip.load_lb}
            onChange={(e) => onField({ load_lb: Number(e.target.value) })}
            required
          />
        </label>

        <label className="field">
          <span>Sample every</span>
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
                {units.distanceStr(i)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <button className="btn btn--primary" type="submit" disabled={loading}>
        {loading ? "Planning…" : "Find safest route"}
      </button>

      {recents.length > 0 && (
        <div className="recents">
          <span className="recents__label">Recent</span>
          <div className="recents__chips">
            {recents.map((r, i) => (
              <button
                key={`${r.origin}-${r.destination}-${i}`}
                type="button"
                className="chip"
                onClick={() => onPickRecent(r)}
                title={`${r.origin} → ${r.destination}`}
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

function shortPlace(label: string): string {
  return label.split(",")[0];
}
