import { formatDay, today } from "./dates";
import { formatCents } from "./money";
import type { ArrearsRow } from "./types";

/** What to write to a member who is behind. It goes to them alone, never to the group. */
export function reminderText(
  row: ArrearsRow,
  groupName: string,
  currency: string,
  day = today(),
): string {
  const money = (cents: number) => formatCents(cents, currency).replace(/\u00a0/g, " ");
  const [firstName] = row.full_name.trim().split(/\s+/);
  return (
    `Hi ${firstName}, a reminder from ${groupName}. By ${formatDay(day)} the contributions come to ` +
    `${money(row.expected_cents)}. You have paid ${money(row.paid_cents)}, so ` +
    `${money(row.arrears_cents)} is left. If you have paid it already, please send me the M-PESA message.`
  );
}

/** Links that open WhatsApp or the messages app with the text ready. The treasurer presses send. */
export function reminderLinks(phone: string | null, text: string) {
  const digits = (phone ?? "").replace(/\D/g, "").replace(/^0/, "254");
  if (!/^254\d{9}$/.test(digits)) return null;
  const words = encodeURIComponent(text);
  return { whatsapp: `https://wa.me/${digits}?text=${words}`, sms: `sms:+${digits}?body=${words}` };
}
