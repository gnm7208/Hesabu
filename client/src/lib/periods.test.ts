import { expect, it } from "vitest";
import { usualPeriods } from "./periods";

it("knows last month, last year and this year on New Year's Day", () => {
  expect(usualPeriods(new Date(2027, 0, 1))).toEqual([
    { label: "Last month", start: "2026-12-01", end: "2026-12-31" },
    { label: "All of 2026", start: "2026-01-01", end: "2026-12-31" },
    { label: "2027 so far", start: "2027-01-01", end: "2027-01-01" },
  ]);
});

it("ends February on the right day", () => {
  expect(usualPeriods(new Date(2028, 2, 31))[0]).toMatchObject({
    start: "2028-02-01",
    end: "2028-02-29",
  });
});
