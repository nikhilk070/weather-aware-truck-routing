import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import { PlaceInput } from "../components/PlaceInput";
import { useCurrentPlace } from "../components/useCurrentPlace";
import {
  defaultTrip,
  departureLimits,
  fromLocalInput,
  toLocalInput,
  type TripInput,
} from "../lib/trip";

/**
 * Trip search on the fleet map, in the manner of a ride app: a small
 * "Where to?" pill that opens a compact form (from, to, departure, load) over
 * the map and hands the trip to the route planner, which plans it.
 */
export function TripSearch({ onPlan }: { onPlan: (trip: TripInput) => void }) {
  const [open, setOpen] = useState(false);
  const [trip, setTrip] = useState<TripInput>(() => ({
    ...defaultTrip(),
    origin: "",
    destination: "",
  }));
  const [note, setNote] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const set = (patch: Partial<TripInput>) => {
    setNote("");
    setTrip((t) => ({ ...t, ...patch }));
  };
  const { locating, locate } = useCurrentPlace((origin) => set({ origin }), setNote);

  // Opening the search puts the cursor in the first empty place field.
  useEffect(() => {
    if (!open) return;
    const fields = form.current?.querySelectorAll<HTMLInputElement>(".field--place input");
    const empty = [...(fields ?? [])].find((f) => !f.value);
    (empty ?? fields?.[0])?.focus();
  }, [open]);

  if (!open)
    return (
      <button className="trip-search paper" onClick={() => setOpen(true)}>
        <Search />
        <span>
          Where to?
          <small>Find the safest route</small>
        </span>
      </button>
    );

  const limits = departureLimits();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!trip.origin.trim() || !trip.destination.trim()) {
      setNote("Enter where the trip starts and where it goes.");
      return;
    }
    onPlan(trip);
  };

  return (
    <form
      ref={form}
      className="trip-search paper is-open"
      aria-label="Plan a trip"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        setOpen(false);
      }}
    >
      <div className="line">
        <h3>Where to?</h3>
        <button type="button" aria-label="Close trip search" onClick={() => setOpen(false)}>
          <X />
        </button>
      </div>
      <div className="route-fields">
        <span className="route-fields__rail" aria-hidden>
          <span className="route-fields__dot route-fields__dot--origin" />
          <span className="route-fields__line" />
          <span className="route-fields__dot route-fields__dot--dest" />
        </span>
        <PlaceInput
          label="From"
          value={trip.origin}
          onChange={(origin) => set({ origin })}
          placeholder="City, State or address"
          onLocate={locate}
          locating={locating}
        />
        <PlaceInput
          label="To"
          value={trip.destination}
          onChange={(destination) => set({ destination })}
          placeholder="City, State or address"
        />
      </div>
      <div className="field-row">
        <label className="field">
          <span className="field__label">Leave</span>
          <input
            type="datetime-local"
            value={toLocalInput(trip.departure)}
            min={limits.min}
            max={limits.max}
            onChange={(e) => {
              const departure = fromLocalInput(e.target.value);
              if (departure) set({ departure });
            }}
            required
          />
        </label>
        <label className="field">
          <span className="field__label">Load (lb)</span>
          <input
            type="number"
            min={0}
            max={200000}
            step={1}
            value={trip.load_lb}
            onChange={(e) => set({ load_lb: Number(e.target.value) })}
            required
          />
        </label>
      </div>
      {note && (
        <p className="trip-search__note" role="status">
          {note}
        </p>
      )}
      <button type="submit" className="black">
        Find safest route
        <ArrowRight />
      </button>
    </form>
  );
}
