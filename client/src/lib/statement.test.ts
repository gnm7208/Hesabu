import { describe, expect, it } from "vitest";
import { paymentsFromCsv, paymentsFromPages, suggestMember, type PageText } from "./statement";
import type { GroupMember } from "./types";

const CSV = `Account Holder:,WANJIKU MWANGI
Receipt No.,Completion Time,Details,Transaction Status,Paid In,Withdrawn,Balance
TCO7A1B2C1,2026-03-24 14:30:05,Funds received from 0712***671 - GRACE WANJIRU,Completed,"2,000.00",,"3,200.00"
TCO7A1B2C2,2026-03-24 15:00:00,Pay Bill to 888880 - KPLC,Completed,,-500.00,"2,700.00"
TCO7A1B2C3,2026-03-25 09:00:00,Pay Bill Reversal,Completed,500.00,,"3,200.00"
TCO7A1B2C4,2026-03-25 10:00:00,Funds received from 0722000111 PETER OTIENO Acc. rent,Failed,900.00,,"3,200.00"
TCO7A1B2C5,2026-03-26 08:15:00,Deposit of funds at an agent,Completed,300.00,,"3,500.00"
`;

describe("CSV statements", () => {
  it("keeps only money that really came in", () => {
    expect(paymentsFromCsv(CSV)).toEqual([
      {
        code: "TCO7A1B2C1",
        amount_cents: 200_000,
        contributed_at: "2026-03-24T14:30:05",
        sender_name: "GRACE WANJIRU",
        phone: "0712***671",
        details: "Funds received from 0712***671 - GRACE WANJIRU",
      },
      expect.objectContaining({ code: "TCO7A1B2C5", phone: "", sender_name: "" }),
    ]);
  });

  it("reads dates with the day first, and refuses days that do not exist", () => {
    const row = (date: string) =>
      paymentsFromCsv(`Receipt No.,Completion Time,Details,Paid In\nTCO7A1B2C1,${date},x,10.00`);
    expect(row("03/08/2026 2:05 PM")?.[0].contributed_at).toBe("2026-08-03T14:05:00");
    expect(row("3-8-26 12:05 AM")?.[0].contributed_at).toBe("2026-08-03T00:05:00");
    expect(row("31/02/2026 10:00")).toEqual([]);
  });

  it("says when a file is not a statement", () => {
    expect(paymentsFromCsv("name,phone\nGrace,0712")).toBeNull();
  });
});

const at = (text: string, x: number, y: number): PageText => ({ text, x, y, width: text.length * 5 });
const right = (text: string, edge: number, y: number) => at(text, edge - text.length * 5, y);
const heading = [
  at("Receipt No.", 20, 100),
  at("Completion Time", 90, 100),
  at("Details", 180, 100),
  at("Transaction", 340, 96),
  at("Status", 340, 106),
  at("Paid In", 420, 100),
  at("Withdrawn", 480, 100),
  at("Balance", 550, 100),
];
const line = (code: string, y: number, paidIn: string, withdrawn: string) => [
  at(code, 20, y),
  at("2026-03-24 14:30:05", 90, y),
  at("Completed", 340, y),
  right(paidIn, 455, y),
  right(withdrawn, 525, y),
  right("3,200.00", 585, y),
];

describe("PDF statements", () => {
  it("tells money in from money out by its column, without needing a minus sign", () => {
    const page = [
      ...heading,
      ...line("TCO7A1B2C1", 120, "2,000.00", "0.00"),
      at("Funds received from", 180, 120),
      at("0712***671 GRACE WANJIRU", 180, 130),
      ...line("TCO7A1B2C2", 145, "0.00", "500.00"),
      at("Pay Bill to KPLC", 180, 145),
    ];
    const found = paymentsFromPages([page]);
    expect(found).toHaveLength(1);
    expect(found?.[0]).toMatchObject({
      code: "TCO7A1B2C1",
      amount_cents: 200_000,
      phone: "0712***671",
      sender_name: "GRACE WANJIRU",
    });
  });

  it("follows details that spread either side of the receipt number", () => {
    const page = [
      ...heading,
      at("Received from 0712***671", 180, 120),
      ...line("TCO7A1B2C1", 125, "10.00", "0.00"),
      at("GRACE WANJIRU", 180, 130),
      at("Received from 0722***111", 180, 145),
      ...line("TCO7A1B2C2", 150, "20.00", "0.00"),
      at("PETER OTIENO", 180, 155),
    ];
    expect(paymentsFromPages([page])?.map((p) => p.sender_name)).toEqual([
      "GRACE WANJIRU",
      "PETER OTIENO",
    ]);
  });

  it("separates cells the PDF joined together, and leaves the page footer out", () => {
    const page = [
      ...heading,
      { text: "TCO7A1B2C1 2026-03-24", x: 20, width: 130, y: 120 },
      at("14:30:05", 90, 132),
      at("From 0712***671", 180, 120),
      at("GRACE WANJIRU", 180, 132),
      { text: "Completed 2,000.00", x: 340, width: 115, y: 120 },
      at("Page 1 of 9 Safaricom", 180, 400),
    ];
    expect(paymentsFromPages([page])?.[0]).toMatchObject({
      contributed_at: "2026-03-24T14:30:05",
      amount_cents: 200_000,
      details: "From 0712***671 GRACE WANJIRU",
    });
  });

  it("carries on over pages that do not repeat the headings", () => {
    const next = [...line("TCO7A1B2C9", 40, "75.00", "0.00"), at("Deposit", 180, 40)];
    expect(paymentsFromPages([heading, next])?.map((p) => p.code)).toEqual(["TCO7A1B2C9"]);
  });

  it("does not give one payment the end of another from the page before", () => {
    const first = [...heading, ...line("TCO7A1B2C1", 120, "10.00", "0.00"), at("Deposit", 180, 120)];
    const next = [
      ...heading,
      at("SOMEBODY ELSE", 180, 113),
      ...line("TCO7A1B2C2", 125, "20.00", "0.00"),
      at("From 0722000111 PETER", 180, 125),
      at("OTIENO", 180, 137),
    ];
    expect(paymentsFromPages([first, next])?.[1].details).toBe("From 0722000111 PETER OTIENO");
  });

  it("says when a PDF has no statement in it", () => {
    expect(paymentsFromPages([[at("Dear customer", 20, 20)]])).toBeNull();
  });
});

describe("suggesting the member", () => {
  const member = (id: string, full_name: string, phone: string | null) =>
    ({ id, full_name, phone, status: "active" }) as GroupMember;
  const grace = member("g", "Grace Wanjiru", "254712345671");
  const pay = (details: string) =>
    paymentsFromCsv(
      `Receipt No.,Completion Time,Details,Paid In\nTCO7A1B2C1,2026-03-24 10:00,${details},10.00`,
    )![0];

  it("trusts a full number, and a hidden one only with a shared name", () => {
    expect(suggestMember(pay("From 0712345671 G W"), [grace])).toBe(grace);
    expect(suggestMember(pay("From 254712***671 GRACE N"), [grace])).toBe(grace);
    expect(suggestMember(pay("From 254712***671 PETER O"), [grace])).toBeUndefined();
    expect(suggestMember(pay("Deposit by GRACE WANJIRU"), [grace])).toBeUndefined();
  });

  it("stays silent when two members fit", () => {
    const mary = member("m", "Mary Wanjiru", "254712999671");
    expect(suggestMember(pay("From 0712***671 WANJIRU"), [grace, mary])).toBeUndefined();
  });
});
