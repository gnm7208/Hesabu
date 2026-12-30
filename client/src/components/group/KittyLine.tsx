import { useContributions } from "../../hooks/useContributions";
import { useLoans } from "../../hooks/useLoans";
import { usePayouts } from "../../hooks/usePayouts";
import { kittyCents } from "../../lib/kitty";
import { formatCents } from "../../lib/money";

/** Before money leaves, a treasurer needs to know it is there. */
export function KittyLine({ groupId, currency }: { groupId: string; currency: string }) {
  const { data: contributions } = useContributions(groupId);
  const { data: payouts } = usePayouts(groupId);
  const { data: loans } = useLoans(groupId);
  if (!contributions || !payouts || !loans) return null;
  const kitty = kittyCents(contributions, payouts, loans);
  return (
    <p className="text-sm text-ink-500">
      In the kitty, by these books:{" "}
      <span className={`tnum font-semibold ${kitty < 0 ? "text-red-600" : "text-ink-900"}`}>
        {formatCents(kitty, currency)}
      </span>
    </p>
  );
}
