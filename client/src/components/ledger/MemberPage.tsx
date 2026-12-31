import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useContributions } from "../../hooks/useContributions";
import { formatDay, today } from "../../lib/dates";
import { formatCentsPlain } from "../../lib/money";
import { reminderLinks, reminderText } from "../../lib/reminder";
import { METHOD_NAME, type ArrearsRow, type Group } from "../../lib/types";
import { ManualAddForm } from "../group/ContributionsPanel";
import { Button } from "../ui/Button";

/** One member's page in the book: what they owe, a reminder, and what they have paid. */
export function MemberPage({
  row,
  group,
  isTreasurer,
  onBack,
}: {
  row: ArrearsRow;
  group: Group;
  isTreasurer: boolean;
  onBack: () => void;
}) {
  const { data: contributions } = useContributions(group.id);
  const [adding, setAdding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const money = (cents: number) => formatCentsPlain(cents, group.currency);
  const owes = row.arrears_cents > 0;
  const links = owes && isTreasurer ? reminderLinks(row.phone, reminderText(row, group.name, group.currency)) : null;
  const paid = (contributions ?? [])
    .filter((c) => c.group_member_id === row.group_member_id)
    .sort((a, b) => b.contributed_at.localeCompare(a.contributed_at));

  // The page changes under the reader's finger, so say where they are now.
  useEffect(() => heading.current?.focus(), []);

  return (
    <section>
      <div className="flex items-center gap-3 border-b border-ink-500 pb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to all members"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg border border-ink-300 text-ink-900 hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-chama-500/40"
        >
          <ArrowLeft size={20} />
        </button>
        <h2 ref={heading} tabIndex={-1} className="ledger-title min-w-0 text-ink-900 outline-none">
          {row.full_name}
        </h2>
      </div>
      <p className={"ledger-answer mt-4 " + (owes ? "text-red-700" : "text-chama-700")}>
        {owes ? `Owes ${money(row.arrears_cents)}` : "Paid up"}
      </p>
      <p className="text-lg text-ink-800">
        Paid {money(row.paid_cents)} of {money(row.expected_cents)}
      </p>

      {isTreasurer && (
        <div className="mt-4 grid grid-cols-2 gap-2">
          {links && (
            <a className="ledger-link ledger-link-main col-span-2" href={links.whatsapp} target="_blank" rel="noreferrer">
              Remind on WhatsApp
            </a>
          )}
          {links && (
            <a className="ledger-link" href={links.sms}>
              Send SMS
            </a>
          )}
          <Button
            variant="secondary"
            aria-expanded={adding}
            className={links ? "" : "col-span-2"}
            onClick={() => setAdding((v) => !v)}
          >
            Add a payment
          </Button>
        </div>
      )}
      {owes && isTreasurer && !links && (
        <p className="mt-2 text-sm text-ink-600">There is no phone number to send a reminder to.</p>
      )}
      {adding && (
        <div className="mt-4">
          <ManualAddForm groupId={group.id} currency={group.currency} member={row.group_member_id} />
        </div>
      )}

      <div className="ledger-head mt-6">
        <span>Payments</span>
        <span>Amount</span>
      </div>
      {paid.length === 0 && <p className="py-3 text-sm text-ink-600">Nothing has been paid yet.</p>}
      <ul>
        {paid.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-3 border-b border-ink-300 py-3">
            <span>
              <span className="block text-[1.0625rem] font-bold text-ink-900">{formatDay(today(new Date(c.contributed_at)))}</span>
              <span className="block text-sm text-ink-600">
                {METHOD_NAME[c.method]}
                {c.mpesa_code && <span className="font-mono"> {c.mpesa_code}</span>}
              </span>
            </span>
            <span className="tnum shrink-0 text-[1.0625rem] font-semibold text-ink-900">{money(c.amount_cents)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
