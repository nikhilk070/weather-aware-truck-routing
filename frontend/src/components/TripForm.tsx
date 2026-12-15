import { useMemo, useState, type FormEvent } from "react";
import type { PlanRequest } from "../types";

interface Props {
  onSubmit: (req: PlanRequest) => void;
  loading: boolean;
}

/** Format a Date for a <input type="datetime-local"> value (local time). */
function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  );
}

const INTERVALS: PlanRequest["sample_interval_miles"][] = [10, 25, 50];

export function TripForm({ onSubmit, loading }: Props) {
  const defaultDeparture = useMemo(() => {
    const d = new Date();
    d.setHours(d.getHours() + 2, 0, 0, 0);
    return toLocalInput(d);
  }, []);

  const [origin, setOrigin] = useState("Denver, CO");
  const [destination, setDestination] = useState("Salt Lake City, UT");
  const [departure, setDeparture] = useState(defaultDeparture);
  const [loadLb, setLoadLb] = useState(42000);
  const [interval, setInterval] = useState<PlanRequest["sample_interval_miles"]>(25);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!origin.trim() || !destination.trim() || loading) return;
    onSubmit({
      origin: origin.trim(),
      destination: destination.trim(),
      // datetime-local is local time; convert to an absolute UTC instant.
      departure: new Date(departure).toISOString(),
      load_lb: loadLb,
      sample_interval_miles: interval,
      heatmap_hours: 48,
    });
  };

  return (
    <form className="form card" onSubmit={handleSubmit}>
      <h2 className="card__title">Plan a trip</h2>

      <label className="field">
        <span>Origin</span>
        <input
          value={origin}
          onChange={(e) => setOrigin(e.target.value)}
          placeholder="City, State or address"
          required
        />
      </label>

      <label className="field">
        <span>Destination</span>
        <input
          value={destination}
          onChange={(e) => setDestination(e.target.value)}
          placeholder="City, State or address"
          required
        />
      </label>

      <label className="field">
        <span>Departure</span>
        <input
          type="datetime-local"
          value={departure}
          onChange={(e) => setDeparture(e.target.value)}
          required
        />
      </label>

      <div className="field-row">
        <label className="field">
          <span>Load weight (lb)</span>
          <input
            type="number"
            min={0}
            max={200000}
            step={1000}
            value={loadLb}
            onChange={(e) => setLoadLb(Number(e.target.value))}
            required
          />
        </label>

        <label className="field">
          <span>Sample every</span>
          <select
            value={interval}
            onChange={(e) =>
              setInterval(Number(e.target.value) as PlanRequest["sample_interval_miles"])
            }
          >
            {INTERVALS.map((i) => (
              <option key={i} value={i}>
                {i} miles
              </option>
            ))}
          </select>
        </label>
      </div>

      <button className="btn btn--primary" type="submit" disabled={loading}>
        {loading ? "Planning…" : "Find safest route"}
      </button>
    </form>
  );
}
