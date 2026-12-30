import type { GroupMember } from "./types";

/**
 * Finds the money received in an M-PESA statement.
 *
 * Safaricom publishes no layout for these files, so this leans on the column headings
 * alone and never on the wording inside "Details". A payment whose sender cannot be
 * read is still returned, for the treasurer to place by hand.
 */

export interface StatementPayment {
  code: string;
  amount_cents: number;
  /** Kenyan time without a zone, the same way payments from pasted SMS are stored. */
  contributed_at: string;
  sender_name: string;
  /** As printed. The middle digits may be hidden with *. */
  phone: string;
  details: string;
}

/** A piece of text on a PDF page. `y` grows down the page. */
export interface PageText {
  text: string;
  x: number;
  width: number;
  y: number;
}

type Column = "receipt" | "time" | "details" | "status" | "paidIn" | "withdrawn" | "balance";
type Row = Partial<Record<Column, string>>;

const HEADINGS: [Column, RegExp][] = [
  ["receipt", /^receipt/i],
  ["time", /^completion/i],
  ["details", /^(details|description)/i],
  ["status", /^(transaction )?status|^transaction$/i],
  ["paidIn", /^paid ?in$/i],
  ["withdrawn", /^withdraw/i],
  ["balance", /^balance$/i],
];

const RECEIPT = /^[A-Z][A-Z0-9]{9}$/;
const PHONE = /(?<!\d)(?:\+?254|0)?[17][\d*xX•]{8}(?![\d*xX•])|(?:\+?254|0)\d{0,3}[*xX•]{2,}\d{1,6}/;

function headingOf(text: string): Column | undefined {
  const tidy = text.trim().replace(/\s+/g, " ");
  return HEADINGS.find(([, pattern]) => pattern.test(tidy))?.[0];
}

function toCents(text = ""): number {
  const amount = Number(text.replace(/[,\s]|ksh|kes/gi, ""));
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

/** Reads 2026-08-03 09:15:00 and 03/08/2026 09:15. The day comes first in Kenya. */
function toLocalTime(text = ""): string | null {
  const match = text.match(
    /(\d{1,4})[-/.](\d{1,2})[-/.](\d{1,4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap]m)?)?/i,
  );
  if (!match) return null;
  const [, first, month, last, hour = "0", minute = "00", second = "00", half] = match;
  const [year, day] = first.length === 4 ? [first, last] : [last, first];
  let hours = Number(hour) % (half ? 12 : 24);
  if (half?.toLowerCase() === "pm") hours += 12;
  const two = (value: string | number) => String(value).padStart(2, "0");
  const iso = `${year.length === 2 ? `20${year}` : year}-${two(month)}-${two(day)}T${two(hours)}:${minute}:${second}`;
  // Date rolls 31 February over to March, so check that the day survived.
  const real = new Date(`${iso}Z`);
  return !Number.isNaN(real.getTime()) && real.toISOString().slice(0, 19) === iso ? iso : null;
}

function readSender(details: string): { phone: string; sender_name: string } {
  const match = details.match(PHONE);
  if (!match) return { phone: "", sender_name: "" };
  const name = details
    .slice((match.index ?? 0) + match[0].length)
    .replace(/\b(acc|account|a\/c)\b.*$/i, "")
    .match(/[A-Za-z][A-Za-z'. ]*(?:-[A-Za-z][A-Za-z'. ]*)*/)?.[0];
  return { phone: match[0].replace(/[xX•]/g, "*"), sender_name: (name ?? "").trim() };
}

function toPayments(rows: Row[]): StatementPayment[] {
  const found = new Map<string, StatementPayment>();
  for (const row of rows) {
    const code = (row.receipt ?? "").trim();
    const amount_cents = toCents(row.paidIn);
    const contributed_at = toLocalTime(row.time);
    const details = (row.details ?? "").replace(/\s+/g, " ").trim();
    if (!RECEIPT.test(code) || amount_cents <= 0 || !contributed_at || found.has(code)) continue;
    if (row.status && !/complete/i.test(row.status)) continue;
    // Money coming back to the treasurer is not somebody paying in.
    if (/revers/i.test(details)) continue;
    found.set(code, {
      code,
      amount_cents,
      contributed_at,
      details: details.slice(0, 500),
      ...readSender(details),
    });
  }
  return [...found.values()];
}

/** Splits CSV text, allowing for quoted amounts such as "2,000.00". */
function readCsv(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const row = rows[rows.length - 1];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        row[row.length - 1] += '"';
        i += 1;
      } else quoted = !quoted;
    } else if (!quoted && char === ",") row.push("");
    else if (!quoted && char === "\n") rows.push([""]);
    else if (quoted || char !== "\r") row[row.length - 1] += char;
  }
  return rows;
}

/** Null when the file has no statement table in it. */
export function paymentsFromCsv(text: string): StatementPayment[] | null {
  const lines = readCsv(text.replace(/^\uFEFF/, ""));
  const headAt = lines.findIndex((line) => {
    const headings = line.map(headingOf);
    return headings.includes("receipt") && headings.includes("paidIn");
  });
  if (headAt < 0) return null;
  const columns = lines[headAt].map(headingOf);
  return toPayments(
    lines.slice(headAt + 1).map((line) => {
      const row: Row = {};
      columns.forEach((column, i) => {
        if (column && row[column] === undefined) row[column] = line[i];
      });
      return row;
    }),
  );
}

interface Span {
  column: Column;
  left: number;
  right: number;
}

/** PDF readers often join neighbouring cells into one piece, so work word by word. */
function splitWords(item: PageText, pattern = /\S+/g): PageText[] {
  const perLetter = item.width / item.text.length;
  return [...item.text.matchAll(pattern)].map((match) => ({
    text: match[0],
    x: item.x + match.index * perLetter,
    width: match[0].length * perLetter,
    y: item.y,
  }));
}

const PRINTED_HEADINGS =
  /receipt( no\.?)?|completion( time)?|details|description|transaction( status)?|status|paid ?in|withdrawn?|balance/gi;

/** Headings can wrap over two lines, so any heading near "Receipt" counts. */
function findColumns(page: PageText[]): { spans: Map<Column, Span>; bottom: number } | null {
  const headings = page.flatMap((item) => splitWords(item, PRINTED_HEADINGS));
  for (const receipt of headings.filter((item) => headingOf(item.text) === "receipt")) {
    const spans = new Map<Column, Span>();
    let bottom = receipt.y;
    for (const item of headings) {
      const column = headingOf(item.text);
      if (!column || Math.abs(item.y - receipt.y) > 14) continue;
      bottom = Math.max(bottom, item.y);
      if (!spans.has(column)) {
        spans.set(column, { column, left: item.x, right: item.x + item.width });
      }
    }
    if ((["time", "details", "paidIn", "withdrawn"] as const).every((c) => spans.has(c))) {
      return { spans, bottom };
    }
  }
  return null;
}

const MONEY = /^-?[\d,]+\.\d{2}$/;
const DATE_OR_TIME = /^(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}:\d{2}(:\d{2})?([ap]m)?|[ap]m)$/i;

/** Sorts a word by what it looks like first, and by where it stands second. */
function columnOf(word: PageText, spans: Map<Column, Span>): Column {
  const middle = word.x + word.width / 2;
  const left = (column: Column) => spans.get(column)?.left ?? Infinity;
  const status = spans.get("status");
  if (MONEY.test(word.text) && middle > (status?.left ?? spans.get("details")!.right)) {
    // Amounts may sit against either edge of their column, so take the closest heading.
    const gap = (span: Span) =>
      Math.min(
        Math.abs(word.x - span.left),
        Math.abs(word.x + word.width - span.right),
        Math.abs(middle - (span.left + span.right) / 2),
      );
    const money = (["paidIn", "withdrawn", "balance"] as const).flatMap((c) => spans.get(c) ?? []);
    return money.reduce((best, span) => (gap(span) < gap(best) ? span : best)).column;
  }
  if (RECEIPT.test(word.text) && middle < left("time")) return "receipt";
  if (DATE_OR_TIME.test(word.text) && middle < left("details")) return "time";
  if (status && middle >= status.left) return "status";
  return "details";
}

// Lines of one payment stand closer together than this. Page footers stand further off.
const LINE_GAP = 18;

/** Null when no page has a statement table on it. */
export function paymentsFromPages(pages: PageText[][]): StatementPayment[] | null {
  let columns: Map<Column, Span> | null = null;
  let centred: boolean | null = null;
  const rows: Row[] = [];

  for (const page of pages) {
    const heading = findColumns(page);
    // Later pages may carry on without repeating the headings.
    columns = heading?.spans ?? columns;
    if (!columns) continue;
    const spans = columns;

    const body = page
      .filter((item) => item.y > (heading?.bottom ?? -Infinity) + 1)
      .flatMap((item) => splitWords(item))
      .map((word) => ({ ...word, column: columnOf(word, spans) }))
      .sort((a, b) => a.y - b.y || a.x - b.x);
    const starts = body.filter((word) => word.column === "receipt");
    if (starts.length === 0) continue;

    // Wrapped details run down from the receipt line, or spread either side of it. Only the
    // first page can say which: a later one may open with the end of the page before.
    centred ??= body.some(
      (w) => w.column === "details" && w.y < starts[0].y - 3 && w.y > starts[0].y - LINE_GAP,
    );
    const pageRows = starts.map((start) => ({ row: {} as Row, lastY: start.y }));
    for (const word of body) {
      let at = starts.findIndex((start) => Math.abs(start.y - word.y) <= 3);
      const wraps = ["details", "time", "status"].includes(word.column);
      if (at < 0 && wraps) {
        at = centred
          ? starts.reduce(
              (best, start, i) =>
                Math.abs(start.y - word.y) < Math.abs(starts[best].y - word.y) ? i : best,
              0,
            )
          : starts.findLastIndex((start) => start.y < word.y);
      }
      if (at < 0) continue;
      const target = pageRows[at];
      if (word.y - target.lastY > LINE_GAP) continue;
      target.lastY = Math.max(target.lastY, word.y);
      target.row[word.column] = `${target.row[word.column] ?? ""} ${word.text}`.trim();
    }
    rows.push(...pageRows.map(({ row }) => row));
  }
  return columns ? toPayments(rows) : null;
}

const words = (name: string) => name.toLowerCase().split(/[^a-z']+/).filter((w) => w.length > 1);

/** Kenyan digits without the leading 0 or 254, so 0712***671 becomes 712***671. */
const bare = (phone: string) => phone.replace(/^(\+?254|0)/, "");

/**
 * The member this payment most likely came from, offered for the treasurer to confirm.
 * A full number settles it. A partly hidden one also needs a shared name, and in both
 * cases only one member may fit.
 */
export function suggestMember(
  payment: StatementPayment,
  members: GroupMember[],
): GroupMember | undefined {
  if (!payment.phone) return undefined;
  const [lead, ...rest] = bare(payment.phone).split(/\*+/);
  const tail = rest.at(-1) ?? "";
  const hidden = rest.length > 0;
  // The name may stand on either side of the number, so look in the whole line.
  const names = words(payment.details);
  const fits = members.filter((member) => {
    if (member.status !== "active" || !member.phone) return false;
    const phone = bare(member.phone);
    if (!hidden) return phone === lead;
    return (
      phone.startsWith(lead) &&
      phone.endsWith(tail) &&
      words(member.full_name).some((word) => names.includes(word))
    );
  });
  return fits.length === 1 ? fits[0] : undefined;
}
