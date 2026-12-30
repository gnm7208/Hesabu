import { ArrowDown, ArrowUp, CheckCircle2, RefreshCw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useMembers } from "../../hooks/useMembers";
import {
  useCancelRound,
  useMarkPayout,
  usePayouts,
  useReorderPayouts,
  useStartRound,
} from "../../hooks/usePayouts";
import { formatDay, today } from "../../lib/dates";
import { formatCents, parseToCents } from "../../lib/money";
import { readMoneyFields } from "../../lib/moneyFields";
import { METHOD_NAME, type Group, type GroupMember, type Payout } from "../../lib/types";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState, ErrorNote, SkeletonRows } from "../ui/Feedback";
import { Field, Input } from "../ui/Input";
import { KittyLine } from "./KittyLine";
import { MoneyFields } from "./MoneyFields";

/** The list with one item moved a place up or down. */
function moved<T>(items: T[], index: number, by: -1 | 1): T[] {
  const next = [...items];
  [next[index], next[index + by]] = [next[index + by], next[index]];
  return next;
}

export function PayoutsPanel({ group, isTreasurer }: { group: Group; isTreasurer: boolean }) {
  const { data: payouts, isLoading } = usePayouts(group.id);
  const { data: members } = useMembers(group.id);
  const reorder = useReorderPayouts(group.id);
  const mark = useMarkPayout(group.id);
  const cancel = useCancelRound(group.id);
  const [paying, setPaying] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  if (isLoading || !payouts || !members) {
    return (
      <Card className="px-4 py-0">
        <SkeletonRows rows={4} />
      </Card>
    );
  }

  const names = new Map(members.map((m) => [m.id, m.full_name]));
  const waiting = payouts.filter((p) => !p.paid_on);
  const paid = payouts.filter((p) => p.paid_on).reverse();
  const next = waiting[0];
  const problem = reorder.error ?? mark.error ?? cancel.error;

  function handlePay(e: FormEvent<HTMLFormElement>, payout: Payout) {
    e.preventDefault();
    mark.mutate(
      { payoutId: payout.id, ...readMoneyFields(e.currentTarget) },
      { onSuccess: () => setPaying(null) },
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <KittyLine groupId={group.id} currency={group.currency} />
      {problem && <ErrorNote>{problem.message}</ErrorNote>}

      {!next && isTreasurer && members.some((m) => m.status === "active") && (
        <StartRound
          key={members.length}
          group={group}
          members={members.filter((m) => m.status === "active")}
        />
      )}
      {!next && !isTreasurer && paid.length === 0 && (
        <Card>
          <EmptyState
            icon={RefreshCw}
            title="No merry-go-round yet"
            hint="Turns appear here once the treasurer starts a round."
          />
        </Card>
      )}

      {next && (
        <section>
          <h2 className="mb-2 font-semibold text-ink-900">
            Next is {names.get(next.group_member_id)}, on {formatDay(next.due_on)}
          </h2>
          <Card className="p-0">
            <ol className="divide-y divide-ink-200/60">
              {waiting.map((payout, i) => {
                const late = payout.due_on < today();
                const name = names.get(payout.group_member_id);
                return (
                  <li key={payout.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="tnum w-6 text-sm text-ink-500">{i + 1}</span>
                      <div className="min-w-32 flex-1">
                        <p className="text-sm font-medium text-ink-900">{name}</p>
                        <p className={`text-xs ${late ? "font-medium text-red-600" : "text-ink-500"}`}>
                          {late ? "Was due " : "Due "}
                          {formatDay(payout.due_on)}
                        </p>
                      </div>
                      <span className="tnum text-sm font-semibold text-ink-900">
                        {formatCents(payout.amount_cents, group.currency)}
                      </span>
                      {isTreasurer && (
                        <span className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            className="size-10 px-0"
                            aria-label={`Move ${name} earlier`}
                            disabled={i === 0 || reorder.isPending}
                            onClick={() => reorder.mutate(moved(waiting, i, -1).map((p) => p.id))}
                          >
                            <ArrowUp size={16} />
                          </Button>
                          <Button
                            variant="ghost"
                            className="size-10 px-0"
                            aria-label={`Move ${name} later`}
                            disabled={i === waiting.length - 1 || reorder.isPending}
                            onClick={() => reorder.mutate(moved(waiting, i, 1).map((p) => p.id))}
                          >
                            <ArrowDown size={16} />
                          </Button>
                          <Button
                            variant={i === 0 ? "primary" : "secondary"}
                            aria-expanded={paying === payout.id}
                            aria-label={`Mark ${name} as paid`}
                            onClick={() => setPaying(paying === payout.id ? null : payout.id)}
                          >
                            Mark paid
                          </Button>
                        </span>
                      )}
                    </div>
                    {paying === payout.id && (
                      <form
                        onSubmit={(e) => handlePay(e, payout)}
                        className="mt-3 flex flex-wrap items-end gap-3 rounded-lg bg-ink-50 p-3"
                      >
                        <MoneyFields />
                        <Button type="submit" disabled={mark.isPending}>
                          {mark.isPending ? "Saving…" : "Save payout"}
                        </Button>
                      </form>
                    )}
                  </li>
                );
              })}
            </ol>
          </Card>
          {isTreasurer && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-ink-600">
              {confirmCancel ? (
                <>
                  <span>Drop the {waiting.length} turns still waiting? Paid turns are kept.</span>
                  <Button
                    variant="danger"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate(undefined, { onSuccess: () => setConfirmCancel(false) })
                    }
                  >
                    Drop them
                  </Button>
                  <Button variant="secondary" autoFocus onClick={() => setConfirmCancel(false)}>
                    Keep the round
                  </Button>
                </>
              ) : (
                <Button variant="ghost" onClick={() => setConfirmCancel(true)}>
                  End this round early
                </Button>
              )}
            </div>
          )}
        </section>
      )}

      {paid.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold text-ink-900">Paid out</h2>
          <Card className="p-0">
            <ul className="divide-y divide-ink-200/60">
              {paid.map((payout) => (
                <li key={payout.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3">
                  <CheckCircle2 size={16} className="text-chama-700" aria-hidden />
                  <div className="min-w-32 flex-1">
                    <p className="text-sm font-medium text-ink-900">
                      {names.get(payout.group_member_id)}
                    </p>
                    <p className="text-xs text-ink-500">
                      {[formatDay(payout.paid_on!), payout.method && METHOD_NAME[payout.method], payout.mpesa_code]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="tnum text-sm font-semibold text-ink-900">
                    {formatCents(payout.amount_cents, group.currency)}
                  </span>
                  {isTreasurer && (
                    <Button
                      variant="ghost"
                      aria-label={`Undo the payout to ${names.get(payout.group_member_id)}`}
                      disabled={mark.isPending}
                      onClick={() => mark.mutate({ payoutId: payout.id, paid_on: null })}
                    >
                      Undo
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}
    </div>
  );
}

function StartRound({ group, members }: { group: Group; members: GroupMember[] }) {
  const start = useStartRound(group.id);
  const [order, setOrder] = useState(members);
  const [skipped, setSkipped] = useState<string[]>([]);
  const taking = order.filter((m) => !skipped.includes(m.id));
  const [amount, setAmount] = useState(
    String((group.contribution_amount_cents * members.length) / 100 || ""),
  );
  const [startOn, setStartOn] = useState(today);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await start.mutateAsync({
        member_ids: taking.map((m) => m.id),
        start_on: startOn,
        amount_cents: parseToCents(amount),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't start the round");
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <h2 className="font-semibold text-ink-900">Start a merry-go-round</h2>
          <p className="mt-0.5 text-sm text-ink-500">
            Put members in the order they will receive the pot. Turns are one{" "}
            {group.contribution_frequency === "weekly" ? "week" : "month"} apart.
          </p>
        </div>
        <ol className="divide-y divide-ink-200/60 rounded-lg border border-ink-200/70">
          {order.map((member, i) => {
            const included = !skipped.includes(member.id);
            return (
              <li key={member.id} className="flex items-center gap-2 py-1 pr-1 pl-3">
                <label className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={included}
                    onChange={() =>
                      setSkipped(
                        included ? [...skipped, member.id] : skipped.filter((id) => id !== member.id),
                      )
                    }
                    className="size-5 accent-chama-600"
                  />
                  <span className={`truncate ${included ? "text-ink-900" : "text-ink-500 line-through"}`}>
                    {member.full_name}
                  </span>
                </label>
                <Button
                  variant="ghost"
                  className="size-10 px-0"
                  aria-label={`Move ${member.full_name} earlier`}
                  type="button"
                  disabled={i === 0}
                  onClick={() => setOrder(moved(order, i, -1))}
                >
                  <ArrowUp size={16} />
                </Button>
                <Button
                  variant="ghost"
                  className="size-10 px-0"
                  aria-label={`Move ${member.full_name} later`}
                  type="button"
                  disabled={i === order.length - 1}
                  onClick={() => setOrder(moved(order, i, 1))}
                >
                  <ArrowDown size={16} />
                </Button>
              </li>
            );
          })}
        </ol>
        <div className="flex flex-wrap gap-3">
          <Field label="First payout">
            <Input type="date" required value={startOn} onChange={(e) => setStartOn(e.target.value)} />
          </Field>
          <Field label={`Each member receives (${group.currency})`}>
            <Input
              inputMode="decimal"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </Field>
        </div>
        {error && <ErrorNote>{error}</ErrorNote>}
        <Button type="submit" className="self-start" disabled={start.isPending || taking.length === 0}>
          {start.isPending ? "Starting…" : `Start with ${taking.length} ${taking.length === 1 ? "turn" : "turns"}`}
        </Button>
      </form>
    </Card>
  );
}
