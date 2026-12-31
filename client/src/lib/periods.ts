import { today } from "./dates";

export interface Period {
  label: string;
  start: string;
  end: string;
}

/** The periods a treasurer closes most, the likeliest first. */
export function usualPeriods(now = new Date()): Period[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = (y: number, m: number, d: number) => today(new Date(y, m, d));
  return [
    // Day 0 of a month is the last day of the one before it.
    { label: "Last month", start: day(year, month - 1, 1), end: day(year, month, 0) },
    { label: `All of ${year - 1}`, start: day(year - 1, 0, 1), end: day(year - 1, 11, 31) },
    { label: `${year} so far`, start: day(year, 0, 1), end: today(now) },
  ];
}
