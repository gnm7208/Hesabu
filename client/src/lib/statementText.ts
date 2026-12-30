import { formatDay } from "./dates";
import { formatCents } from "./money";
import type { Statement, StatementSummary } from "./types";

export interface KittyRow {
  label: string;
  cents: number;
}

/** How the kitty got from its opening to its closing amount. Null on older statements. */
export function kittyRows(summary: StatementSummary): KittyRow[] | null {
  const { opening_cents, closing_cents, payouts, loans, repayments } = summary;
  if (opening_cents === undefined || closing_cents === undefined) return null;
  const sum = (lines: { amount_cents: number }[] = []) =>
    lines.reduce((total, line) => total + line.amount_cents, 0);
  return [
    { label: "Kitty at the start", cents: opening_cents },
    { label: "Contributions", cents: summary.total_collected_cents },
    { label: "Loan repayments", cents: sum(repayments) },
    { label: "Payouts", cents: -sum(payouts) },
    { label: "Loans given", cents: -sum(loans) },
    { label: "Kitty at the end", cents: closing_cents },
  ].filter((row, i, all) => row.cents !== 0 || i === 0 || i === all.length - 1);
}

/** The statement as a message for the group chat. Phone numbers are left out. */
export function statementText(statement: Statement, groupName: string, currency: string): string {
  const { summary } = statement;
  const money = (cents: number) => formatCents(cents, currency).replace(/\u00a0/g, " ");
  const section = (title: string, lines: string[]) =>
    lines.length > 0 ? ["", `*${title}*`, ...lines] : [];
  const moves = (lines: { full_name: string; amount_cents: number; date: string }[] = []) =>
    lines.map((l) => `${l.full_name}: ${money(l.amount_cents)}, ${formatDay(l.date)}`);

  return [
    `*${groupName}*`,
    `Statement for ${formatDay(statement.period_start)} to ${formatDay(statement.period_end)}`,
    ...section(
      "Contributions",
      summary.per_member.map((m) => `${m.full_name}: ${money(m.paid_cents)}`),
    ),
    ...(summary.unmatched_cents ? [`Not matched to a member: ${money(summary.unmatched_cents)}`] : []),
    ...section("Payouts", moves(summary.payouts)),
    ...section("Loans given", moves(summary.loans)),
    ...section("Loan repayments", moves(summary.repayments)),
    ...section(
      "Kitty",
      (kittyRows(summary) ?? []).map((row) => `${row.label}: ${money(row.cents)}`),
    ),
  ].join("\n");
}
