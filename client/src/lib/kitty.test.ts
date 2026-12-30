import { expect, test } from "vitest";
import { formatDay, today } from "./dates";
import { kittyCents, loanInterestCents } from "./kitty";
import type { Contribution, Loan, Payout } from "./types";

const contribution = (amount_cents: number) => ({ amount_cents }) as Contribution;
const payout = (amount_cents: number, paid_on: string | null) =>
  ({ amount_cents, paid_on }) as Payout;
const loan = (principal_cents: number, paid_cents: number) =>
  ({ principal_cents, paid_cents }) as Loan;

test("the kitty counts contributions and repayments, less paid turns and money lent", () => {
  expect(
    kittyCents(
      [contribution(500), contribution(300)],
      [payout(200, "2026-12-01"), payout(200, null)],
      [loan(400, 150)],
    ),
  ).toBe(350);
  expect(kittyCents([], [], [])).toBe(0);
});

test("interest matches the server", () => {
  // The same figures as server/tests/test_loans.py.
  expect(loanInterestCents(1_000_000, 1000, 3)).toBe(300_000);
  expect(loanInterestCents(333, 150, 1)).toBe(5);
});

test("a day is read and written on the local clock", () => {
  expect(today(new Date(2026, 0, 5, 0, 30))).toBe("2026-01-05");
  expect(formatDay("2026-01-05")).toBe("5 Jan 2026");
});
