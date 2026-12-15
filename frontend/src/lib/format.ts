/** Pure unit conversions and number formatting. No React, no state. */

export const MI_TO_KM = 1.609344;
export const LB_TO_KG = 0.45359237;

export const miToKm = (mi: number) => mi * MI_TO_KM;
export const mphToKph = (mph: number) => mph * MI_TO_KM;
export const inToMm = (inches: number) => inches * 25.4;
export const lbToKg = (lb: number) => lb * LB_TO_KG;
export const fToC = (f: number) => ((f - 32) * 5) / 9;

/** Format travel time as "9h 20m" from seconds. */
export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Short weekday + clock, e.g. "Wed 8:00 AM". */
export function formatClock(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
