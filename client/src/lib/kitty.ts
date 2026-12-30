import type { Contribution, Loan, Payout } from "./types";

/** What should be in the kitty: everything that came in, less everything that went out. */
export function kittyCents(contributions: Contribution[], payouts: Payout[], loans: Loan[]): number {
  const add = (amounts: number[]) => amounts.reduce((sum, amount) => sum + amount, 0);
  return (
    add(contributions.map((c) => c.amount_cents)) +
    add(loans.map((l) => l.paid_cents - l.principal_cents)) -
    add(payouts.filter((p) => p.paid_on).map((p) => p.amount_cents))
  );
}

/** Mirrors `position` in server/services/loan_service.py, for the preview before a loan is saved. */
export function loanInterestCents(principal: number, monthlyRateBps: number, months: number): number {
  return Math.floor((principal * monthlyRateBps * months + 5_000) / 10_000);
}
