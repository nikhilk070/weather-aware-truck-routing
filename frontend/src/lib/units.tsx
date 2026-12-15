import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { fToC, lbToKg, miToKm, mphToKph } from "./format";

export type DistanceUnit = "mi" | "km";
export type TempUnit = "F" | "C";
export type WeightUnit = "lb" | "kg";

interface UnitState {
  distance: DistanceUnit;
  temp: TempUnit;
  weight: WeightUnit;
}

interface UnitsApi extends UnitState {
  setDistance: (u: DistanceUnit) => void;
  setTemp: (u: TempUnit) => void;
  setWeight: (u: WeightUnit) => void;
  /** Format a distance given in miles. */
  distanceStr: (miles: number, digits?: number) => string;
  /** Format a speed given in mph. */
  speedStr: (mph: number) => string;
  /** Format a temperature given in °F (null -> "—"). */
  tempStr: (f: number | null | undefined) => string;
  /** Format a weight given in lb. */
  weightStr: (lb: number) => string;
}

const STORAGE_KEY = "watr.units";

function load(): UnitState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { distance: "mi", temp: "F", weight: "lb", ...JSON.parse(raw) };
  } catch {
    /* ignore */
  }
  return { distance: "mi", temp: "F", weight: "lb" };
}

const UnitsContext = createContext<UnitsApi | null>(null);

export function UnitsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<UnitState>(load);

  const persist = useCallback((next: UnitState) => {
    setState(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const api = useMemo<UnitsApi>(() => {
    const nf = (n: number, d: number) =>
      n.toLocaleString(undefined, { maximumFractionDigits: d });
    return {
      ...state,
      setDistance: (u) => persist({ ...state, distance: u }),
      setTemp: (u) => persist({ ...state, temp: u }),
      setWeight: (u) => persist({ ...state, weight: u }),
      distanceStr: (miles, digits = 0) =>
        state.distance === "km" ? `${nf(miToKm(miles), digits)} km` : `${nf(miles, digits)} mi`,
      speedStr: (mph) =>
        state.distance === "km" ? `${nf(mphToKph(mph), 0)} km/h` : `${nf(mph, 0)} mph`,
      tempStr: (f) =>
        f == null ? "—" : state.temp === "C" ? `${nf(fToC(f), 0)}°C` : `${nf(f, 0)}°F`,
      weightStr: (lb) =>
        state.weight === "kg" ? `${nf(lbToKg(lb), 0)} kg` : `${nf(lb, 0)} lb`,
    };
  }, [state, persist]);

  return <UnitsContext.Provider value={api}>{children}</UnitsContext.Provider>;
}

export function useUnits(): UnitsApi {
  const ctx = useContext(UnitsContext);
  if (!ctx) throw new Error("useUnits must be used within UnitsProvider");
  return ctx;
}
