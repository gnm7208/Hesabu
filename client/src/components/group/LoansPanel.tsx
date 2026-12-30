import { HandCoins, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  useAddRepayment,
  useCreateLoan,
  useDeleteLoan,
  useDeleteRepayment,
  useLoans,
} from "../../hooks/useLoans";
import { useMembers } from "../../hooks/useMembers";
import { formatDay, today } from "../../lib/dates";
import { loanInterestCents } from "../../lib/kitty";
import { formatCents, parseToCents } from "../../lib/money";
import { readMoneyFields } from "../../lib/moneyFields";
import { METHOD_NAME, type Group, type GroupMember, type Loan } from "../../lib/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState, ErrorNote, SkeletonRows } from "../ui/Feedback";
import { Field, Input, Select } from "../ui/Input";
import { KittyLine } from "./KittyLine";
import { MoneyFields } from "./MoneyFields";

export function LoansPanel({ group, isTreasurer }: { group: Group; isTreasurer: boolean }) {
  const { data: loans, isLoading } = useLoans(group.id);
  const { data: members } = useMembers(group.id);
  const [lending, setLending] = useState(false);

  if (isLoading || !loans || !members) {
    return (
      <Card className="px-4 py-0">
        <SkeletonRows rows={3} />
      </Card>
    );
  }

  const names = new Map(members.map((m) => [m.id, m.full_name]));
  const open = loans.filter((l) => l.balance_cents > 0);
  const repaid = loans.filter((l) => l.balance_cents === 0);
  const owed = open.reduce((sum, l) => sum + l.balance_cents, 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {open.length > 0 && (
            <p className="text-sm text-ink-500">
              Members owe the group{" "}
              <span className="tnum font-semibold text-ink-900">{formatCents(owed, group.currency)}</span>
            </p>
          )}
          <KittyLine groupId={group.id} currency={group.currency} />
        </div>
        {isTreasurer && (
          <Button aria-expanded={lending} onClick={() => setLending((v) => !v)}>
            <Plus size={15} /> New loan
          </Button>
        )}
      </div>

      {lending && (
        <LoanForm
          group={group}
          members={members.filter((m) => m.status === "active")}
          onSaved={() => setLending(false)}
        />
      )}

      {loans.length === 0 && !lending && (
        <Card>
          <EmptyState
            icon={HandCoins}
            title="No loans yet"
            hint={
              isTreasurer
                ? "Record money lent to a member and Hesabu tracks what comes back, and when."
                : "Loans to members appear here once the treasurer records them."
            }
          />
        </Card>
      )}

      {[...open, ...repaid].map((loan) => (
        <LoanCard
          key={loan.id}
          loan={loan}
          name={names.get(loan.group_member_id) ?? "Former member"}
          currency={group.currency}
          isTreasurer={isTreasurer}
        />
      ))}
    </div>
  );
}

function LoanCard({
  loan,
  name,
  currency,
  isTreasurer,
}: {
  loan: Loan;
  name: string;
  currency: string;
  isTreasurer: boolean;
}) {
  const repay = useAddRepayment(loan.group_id);
  const removeRepayment = useDeleteRepayment(loan.group_id);
  const removeLoan = useDeleteLoan(loan.group_id);
  const [repaying, setRepaying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = loan.balance_cents === 0;
  const problem = error ?? repay.error?.message ?? removeRepayment.error?.message ?? removeLoan.error?.message;

  function handleRepay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const form = e.currentTarget;
    try {
      const amount_cents = parseToCents(String(new FormData(form).get("amount")));
      repay.mutate(
        { loanId: loan.id, amount_cents, ...readMoneyFields(form) },
        { onSuccess: () => setRepaying(false) },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that amount");
    }
  }

  return (
    <Card>
      <article aria-label={`Loan to ${name}`}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-ink-900">{name}</h3>
            <p className="mt-0.5 text-sm text-ink-500">
              {formatCents(loan.principal_cents, currency)} lent on {formatDay(loan.issued_on)}
              {loan.note ? `, ${loan.note}` : ""}
            </p>
            <p className="text-sm text-ink-500">
              {loan.monthly_rate_bps === 0
                ? "No interest"
                : `${loan.monthly_rate_bps / 100}% a month, ${formatCents(loan.interest_cents, currency)} interest`}
              {`, over ${loan.term_months} ${loan.term_months === 1 ? "month" : "months"}`}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="tnum text-lg font-semibold text-ink-900">
              {done ? "Repaid" : formatCents(loan.balance_cents, currency)}
            </p>
            {!done && (
              <p className="text-sm text-ink-500">left of {formatCents(loan.total_cents, currency)}</p>
            )}
            {loan.overdue_cents > 0 && (
              <p className="text-sm font-medium text-red-600">
                {formatCents(loan.overdue_cents, currency)} overdue
              </p>
            )}
            {loan.overdue_cents === 0 && loan.next_due_on && (
              <p className="text-sm text-ink-500">Next part due {formatDay(loan.next_due_on)}</p>
            )}
          </div>
        </div>

        {loan.repayments.length > 0 && (
          <ul className="mt-3 divide-y divide-ink-200/60 border-t border-ink-200/60">
            {loan.repayments.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="flex-1 text-ink-600">
                  {[formatDay(r.paid_on), METHOD_NAME[r.method], r.mpesa_code].filter(Boolean).join(" · ")}
                </span>
                <span className="tnum font-medium text-ink-900">
                  {formatCents(r.amount_cents, currency)}
                </span>
                {isTreasurer && (
                  <Button
                    variant="ghost"
                    aria-label={`Remove the repayment of ${formatCents(r.amount_cents, currency)}`}
                    disabled={removeRepayment.isPending}
                    onClick={() => removeRepayment.mutate({ loanId: loan.id, repaymentId: r.id })}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {isTreasurer && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {!done && (
              <Button variant="secondary" aria-expanded={repaying} onClick={() => setRepaying((v) => !v)}>
                Record a repayment
              </Button>
            )}
            {loan.repayments.length === 0 &&
              (confirming ? (
                <>
                  <span className="text-sm text-ink-600">Delete this loan? It cannot be undone.</span>
                  <Button variant="danger" disabled={removeLoan.isPending} onClick={() => removeLoan.mutate(loan.id)}>
                    Delete loan
                  </Button>
                  <Button variant="secondary" autoFocus onClick={() => setConfirming(false)}>
                    Keep it
                  </Button>
                </>
              ) : (
                <Button variant="ghost" onClick={() => setConfirming(true)}>
                  Delete
                </Button>
              ))}
          </div>
        )}
        {repaying && !done && (
          <form
            onSubmit={handleRepay}
            className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-ink-50 p-3"
          >
            <Field label={`Amount (${currency})`}>
              <Input name="amount" inputMode="decimal" required autoFocus autoComplete="off" />
            </Field>
            <MoneyFields />
            <Button type="submit" disabled={repay.isPending}>
              {repay.isPending ? "Saving…" : "Save repayment"}
            </Button>
          </form>
        )}
        {problem && (
          <div className="mt-3">
            <ErrorNote>{problem}</ErrorNote>
          </div>
        )}
      </article>
    </Card>
  );
}

function LoanForm({
  group,
  members,
  onSaved,
}: {
  group: Group;
  members: GroupMember[];
  onSaved: () => void;
}) {
  const create = useCreateLoan(group.id);
  const [amount, setAmount] = useState("");
  const [rate, setRate] = useState("0");
  const [months, setMonths] = useState("3");
  const [error, setError] = useState<string | null>(null);
  const principal = Math.round(Number(amount.replace(/,/g, "")) * 100) || 0;
  const bps = Math.round(Number(rate) * 100) || 0;
  const term = Number(months) || 0;
  const total = principal + loanInterestCents(principal, bps, term);

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const data = new FormData(e.currentTarget);
    try {
      await create.mutateAsync({
        group_member_id: String(data.get("member")),
        principal_cents: parseToCents(amount),
        monthly_rate_bps: bps,
        term_months: term,
        issued_on: String(data.get("issued_on")),
        note: String(data.get("note") ?? "").trim() || null,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the loan");
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-3">
        <Field label="Member">
          <Select name="member" required defaultValue="">
            <option value="" disabled>
              Select member
            </option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.full_name}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={`Amount lent (${group.currency})`}>
            <Input inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Interest a month (%)">
            <Input type="number" min="0" max="100" step="0.01" required value={rate} onChange={(e) => setRate(e.target.value)} />
          </Field>
          <Field label="Months to repay">
            <Input type="number" min="1" max="120" step="1" required value={months} onChange={(e) => setMonths(e.target.value)} />
          </Field>
          <Field label="Day it was given">
            <Input type="date" name="issued_on" required max={today()} defaultValue={today()} />
          </Field>
        </div>
        <Field label="What for (optional)">
          <Input name="note" maxLength={255} autoComplete="off" />
        </Field>
        {principal > 0 && term > 0 && (
          <p className="text-sm text-ink-600">
            They repay <span className="tnum font-semibold text-ink-900">{formatCents(total, group.currency)}</span> in
            total, about {formatCents(Math.round(total / term), group.currency)} a month.
          </p>
        )}
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" className="self-start" disabled={create.isPending}>
          {create.isPending ? "Saving…" : "Save loan"}
        </Button>
      </form>
    </Card>
  );
}
