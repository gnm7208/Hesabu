import { expect, it } from "vitest";
import { kittyRows, statementText } from "./statementText";
import type { Statement } from "./types";

const statement = {
  period_start: "2026-08-01",
  period_end: "2026-08-31",
  summary: {
    total_collected_cents: 300_000,
    unmatched_cents: 0,
    per_member: [{ full_name: "Grace Wanjiru", phone: "254712345671", paid_cents: 300_000 }],
    arrears: [],
    payouts: [{ full_name: "Grace Wanjiru", amount_cents: 80_000, date: "2026-08-20" }],
    loans: [],
    repayments: [],
    opening_cents: 0,
    closing_cents: 220_000,
  },
} as unknown as Statement;

it("lists only what moved, and adds up to the closing kitty", () => {
  const rows = kittyRows(statement.summary)!;
  expect(rows.map((row) => row.label)).toEqual([
    "Kitty at the start",
    "Contributions",
    "Payouts",
    "Kitty at the end",
  ]);
  const closing = rows.pop()!;
  expect(rows.reduce((sum, row) => sum + row.cents, 0)).toBe(closing.cents);
});

it("writes a message for the group without anyone's phone number", () => {
  const text = statementText(statement, "Umoja Chama", "KES");
  expect(text).toContain("Statement for 1 Aug 2026 to 31 Aug 2026");
  expect(text).toContain("Grace Wanjiru: Ksh 800.00, 20 Aug 2026");
  expect(text).not.toContain("254712345671");
  expect(text).not.toContain("Loans given");
});

it("still reads statements made before payouts and loans were included", () => {
  const { opening_cents: _o, closing_cents: _c, payouts: _p, loans: _l, repayments: _r, ...old } =
    statement.summary;
  expect(kittyRows(old)).toBeNull();
  expect(statementText({ ...statement, summary: old }, "Umoja", "KES")).not.toContain("Kitty");
});
