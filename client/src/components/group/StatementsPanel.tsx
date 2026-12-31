import { ChevronRight, FileText, Share2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useAppearance } from "../../hooks/useAppearance";
import { useGenerateStatement, useStatements } from "../../hooks/useStatements";
import { ApiError } from "../../lib/api";
import { formatDay } from "../../lib/dates";
import { formatCents, formatCentsShort } from "../../lib/money";
import { usualPeriods } from "../../lib/periods";
import { kittyRows, statementText } from "../../lib/statementText";
import type { Statement, StatementLine } from "../../lib/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState, ErrorNote, SkeletonRows } from "../ui/Feedback";
import { Field, Input } from "../ui/Input";

export function StatementsPanel({
  groupId,
  groupName,
  currency,
  isTreasurer,
}: {
  groupId: string;
  groupName: string;
  currency: string;
  isTreasurer: boolean;
}) {
  const { data: statements, isLoading } = useStatements(groupId);
  const [selected, setSelected] = useState<Statement | null>(null);

  return (
    <div className="flex flex-col gap-4">
      {isTreasurer && <GenerateForm groupId={groupId} onDone={setSelected} />}

      {isLoading && (
        <Card className="px-4 py-0">
          <SkeletonRows rows={3} />
        </Card>
      )}

      {statements?.length === 0 && (
        <Card className="animate-rise">
          <EmptyState
            icon={FileText}
            title="No statements yet"
            hint={
              isTreasurer
                ? "Generate one to freeze a period's money in and out into a record you can share."
                : "Statements appear here once the treasurer closes a period."
            }
          />
        </Card>
      )}

      {statements && statements.length > 0 && (
        <Card className="divide-y divide-ink-200/60 p-0">
          {statements.map((s, i) => (
            <button
              key={s.id}
              onClick={() => setSelected(s)}
              className="group animate-rise flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors duration-150 first:rounded-t-xl last:rounded-b-xl hover:bg-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-chama-500/40"
              style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ink-100 text-ink-500">
                  <FileText size={15} />
                </span>
                <span className="tnum text-sm font-medium text-ink-900">
                  {formatDay(s.period_start)} to {formatDay(s.period_end)}
                </span>
              </div>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="tnum text-sm font-semibold text-ink-900">
                  {formatCents(s.summary.total_collected_cents, currency)}
                </span>
                {/* Nudges toward the row it opens — the arrow leans in on hover. */}
                <ChevronRight
                  size={15}
                  className="text-ink-300 transition-transform duration-150 ease-out-strong group-hover:translate-x-0.5 group-hover:text-ink-500"
                />
              </span>
            </button>
          ))}
        </Card>
      )}

      {selected && (
        <StatementDetail
          key={selected.id}
          statement={selected}
          groupName={groupName}
          currency={currency}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function GenerateForm({
  groupId,
  onDone,
}: {
  groupId: string;
  onDone: (statement: Statement) => void;
}) {
  const generateStatement = useGenerateStatement(groupId);
  const [periodStart, setPeriodStart] = useState("");
  const [periodEnd, setPeriodEnd] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function generate(start: string, end: string) {
    setError(null);
    try {
      onDone(await generateStatement.mutateAsync({ period_start: start, period_end: end }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't generate statement");
    }
  }

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm text-ink-500">Make one for</span>
        {usualPeriods().map((period) => (
          <Button
            key={period.label}
            variant="secondary"
            disabled={generateStatement.isPending}
            onClick={() => generate(period.start, period.end)}
          >
            {period.label}
          </Button>
        ))}
      </div>
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          void generate(periodStart, periodEnd);
        }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Field label="Period start">
          <Input
            type="date"
            required
            value={periodStart}
            onChange={(e) => setPeriodStart(e.target.value)}
          />
        </Field>
        <Field label="Period end">
          <Input
            type="date"
            required
            value={periodEnd}
            onChange={(e) => setPeriodEnd(e.target.value)}
          />
        </Field>
        <Button type="submit" disabled={generateStatement.isPending}>
          {generateStatement.isPending ? "Generating…" : "Generate statement"}
        </Button>
      </form>
      {error && (
        <div className="mt-3">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
    </Card>
  );
}

function Moves({
  title,
  lines,
  currency,
}: {
  title: string;
  lines: StatementLine[] | undefined;
  currency: string;
}) {
  if (!lines?.length) return null;
  return (
    <section className="mt-5 text-sm">
      <h4 className="text-ink-500">{title}</h4>
      <ul className="mt-1.5">
        {lines.map((line, i) => (
          <li key={i} className="flex justify-between gap-3 border-t border-ink-200/60 py-2">
            <span className="text-ink-900">
              {line.full_name}
              <span className="block text-xs text-ink-500">{formatDay(line.date)}</span>
            </span>
            <span className="tnum font-medium text-ink-700">
              {formatCents(line.amount_cents, currency)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatementDetail({
  statement,
  groupName,
  currency,
  onClose,
}: {
  statement: Statement;
  groupName: string;
  currency: string;
  onClose: () => void;
}) {
  const { summary } = statement;
  const kitty = kittyRows(summary);
  const { look } = useAppearance();
  const [note, setNote] = useState("");

  async function share() {
    const text = statementText(statement, groupName, currency);
    try {
      if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setNote("Copied. Paste it in the group chat.");
      }
    } catch (error) {
      // Closing the share sheet is a choice, not a failure.
      if (!(error instanceof Error && error.name === "AbortError")) setNote("Could not share it.");
    }
  }

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-medium text-ink-900">
          {formatDay(statement.period_start)} to {formatDay(statement.period_end)}
        </h3>
        <button onClick={onClose} className="text-sm text-ink-400 hover:text-ink-700">
          Close
        </button>
      </div>
      <dl className="statement-tiles mb-5 grid grid-cols-3 gap-2.5 text-sm">
        <div className="rounded-lg bg-ink-50 px-2 py-2.5 sm:px-3">
          <dt className="text-xs text-ink-500">Collected</dt>
          <dd className="tnum mt-0.5 font-semibold text-ink-900">
            {formatCentsShort(summary.total_collected_cents, currency)}
          </dd>
        </div>
        <div className="rounded-lg bg-ink-50 px-2 py-2.5 sm:px-3">
          <dt className="text-xs text-ink-500">Expected</dt>
          <dd className="tnum mt-0.5 font-semibold text-ink-900">
            {formatCentsShort(summary.total_expected_cents, currency)}
          </dd>
        </div>
        <div className="rounded-lg bg-amber-50 px-2 py-2.5 sm:px-3">
          <dt className="text-xs text-amber-700/80">Unmatched</dt>
          <dd className="tnum mt-0.5 font-semibold text-amber-700">
            {formatCentsShort(summary.unmatched_cents, currency)}
          </dd>
        </div>
      </dl>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-ink-500">
            <th className="pb-1.5 font-normal">Member</th>
            <th className="pb-1.5 text-right font-normal">Paid</th>
          </tr>
        </thead>
        <tbody>
          {summary.per_member.map((row) => (
            <tr key={row.group_member_id} className="border-t border-ink-200/60">
              <td className="py-2 text-ink-900">{row.full_name}</td>
              <td className="tnum py-2 text-right font-medium text-ink-700">{formatCents(row.paid_cents, currency)}</td>
            </tr>
          ))}
          {look === "ledger" && summary.unmatched_cents > 0 && (
            <tr className="border-t border-ink-200/60 text-ink-600">
              <td className="py-2">No member yet</td>
              <td className="tnum py-2 text-right">{formatCents(summary.unmatched_cents, currency)}</td>
            </tr>
          )}
        </tbody>
      </table>
      <Moves title="Payouts" lines={summary.payouts} currency={currency} />
      <Moves title="Loans given" lines={summary.loans} currency={currency} />
      <Moves title="Loan repayments" lines={summary.repayments} currency={currency} />
      {kitty && (
        <dl className="kitty mt-5 rounded-lg bg-ink-50 px-3 py-2 text-sm">
          {kitty.map((row, i) => (
            <div
              key={row.label}
              className={
                "flex justify-between gap-3 py-1 " +
                (i === kitty.length - 1
                  ? "mt-1 border-t border-ink-200 pt-2 font-semibold text-ink-900"
                  : "text-ink-600")
              }
            >
              <dt>{row.label}</dt>
              <dd className="tnum">{formatCents(row.cents, currency)}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button variant={look === "ledger" ? "primary" : "secondary"} onClick={share}>
          <Share2 size={15} />
          Share with the group
        </Button>
        <span role="status" className="text-sm text-ink-600">
          {note}
        </span>
      </div>
      {summary.arrears.length > 0 && (
        <p className="mt-3 text-xs text-red-600">
          {summary.arrears.length} member(s) still in arrears for this period.
        </p>
      )}
    </Card>
  );
}
