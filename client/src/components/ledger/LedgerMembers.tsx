import { useArrears } from "../../hooks/useContributions";
import { formatCentsPlain } from "../../lib/money";
import type { Group } from "../../lib/types";
import { MembersPanel } from "../group/MembersPanel";
import { SkeletonRows } from "../ui/Feedback";
import { MemberPage } from "./MemberPage";

/** Who has paid and who has not, those who owe the most first. A name opens that member's page. */
export function LedgerMembers({
  group,
  isTreasurer,
  open,
  onOpen,
}: {
  group: Group;
  isTreasurer: boolean;
  /** The member whose page is open. */
  open: string | null;
  onOpen: (memberId: string | null) => void;
}) {
  const { data: arrears, isLoading } = useArrears(group.id);

  if (isLoading) return <SkeletonRows rows={5} />;

  const rows = [...(arrears ?? [])].sort((a, b) => b.arrears_cents - a.arrears_cents);
  const chosen = rows.find((r) => r.group_member_id === open);
  if (chosen) {
    return <MemberPage row={chosen} group={group} isTreasurer={isTreasurer} onBack={() => onOpen(null)} />;
  }

  return (
    <>
      {rows.length > 0 && (
        <div>
          <div className="ledger-head">
            <span>Member</span>
            <span>Left to pay</span>
          </div>
          <ul>
            {rows.map((row) => (
              <li key={row.group_member_id} className="border-b border-ink-300">
                <button
                  type="button"
                  onClick={() => onOpen(row.group_member_id)}
                  className="flex w-full items-start justify-between gap-3 py-3 text-left hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-chama-500/40"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[1.0625rem] font-bold text-ink-900">{row.full_name}</span>
                    <span className="block text-sm text-ink-600">
                      Paid {formatCentsPlain(row.paid_cents, group.currency)}
                    </span>
                  </span>
                  <span
                    className={
                      "tnum shrink-0 text-[1.0625rem] font-semibold " +
                      (row.arrears_cents > 0 ? "text-red-700" : "text-chama-700")
                    }
                  >
                    {row.arrears_cents > 0
                      ? `Owes ${formatCentsPlain(row.arrears_cents, group.currency)}`
                      : "Paid up"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <details className="mt-6" open={rows.length === 0}>
        <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-bold text-chama-700">
          {isTreasurer ? "Add or remove members" : "Phone numbers and roles"}
        </summary>
        <div className="pt-2">
          <MembersPanel groupId={group.id} isTreasurer={isTreasurer} />
        </div>
      </details>
    </>
  );
}
