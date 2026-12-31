import { ChevronRight } from "lucide-react";
import { useArrears, useContributions } from "../../hooks/useContributions";
import { formatCentsPlain } from "../../lib/money";
import { Skeleton } from "../ui/Feedback";

/** The one thing the treasurer opened the app for, in a sentence: how much is still to come in. */
export function LedgerHeadline({
  groupId,
  currency,
  onUnmatched,
}: {
  groupId: string;
  currency: string;
  onUnmatched: () => void;
}) {
  const { data: arrears, isLoading } = useArrears(groupId);
  const { data: contributions } = useContributions(groupId);

  if (isLoading) return <Skeleton className="mb-6 h-24 w-full" />;

  const rows = arrears ?? [];
  const paid = rows.reduce((sum, r) => sum + r.paid_cents, 0);
  const expected = rows.reduce((sum, r) => sum + r.expected_cents, 0);
  const left = rows.reduce((sum, r) => sum + r.arrears_cents, 0);
  const behind = rows.filter((r) => r.arrears_cents > 0).length;
  const loose = (contributions ?? []).filter((c) => c.match_confidence === "unmatched");
  const looseCents = loose.reduce((sum, c) => sum + c.amount_cents, 0);
  const money = (cents: number) => formatCentsPlain(cents, currency);

  return (
    <section className="mb-6" aria-label="Where the chama stands">
      {rows.length > 0 && (
        <>
          <p className="text-lg text-ink-800">
            {behind === 0
              ? `All ${rows.length} members are up to date.`
              : `${behind} of ${rows.length} members ${behind === 1 ? "is" : "are"} behind.`}
          </p>
          <p className="ledger-answer text-ink-900">
            {left > 0 ? `${money(left)} is still to come in.` : "Everyone has paid."}
          </p>
        </>
      )}
      {expected > 0 && (
        <>
          <div
            role="progressbar"
            aria-label="Collected"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, Math.round((paid / expected) * 100))}
            className="mt-3 h-2 bg-ink-200"
          >
            <div className="h-full bg-chama-600" style={{ width: `${Math.min(100, (paid / expected) * 100)}%` }} />
          </div>
          <p className="mt-2 flex justify-between gap-3 text-sm text-ink-600">
            Collected
            <span className="tnum font-semibold text-ink-900">
              {money(paid)} of {money(expected)}
            </span>
          </p>
        </>
      )}
      {loose.length > 0 && (
        <button
          type="button"
          onClick={onUnmatched}
          className="mt-4 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-ink-300 bg-ink-100 px-3 py-2 text-left text-sm text-ink-900 hover:border-ink-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
        >
          {loose.length === 1
            ? `1 payment of ${money(looseCents)} has no member yet`
            : `${loose.length} payments, ${money(looseCents)} in all, have no member yet`}
          <ChevronRight size={18} className="shrink-0" aria-hidden />
        </button>
      )}
    </section>
  );
}
