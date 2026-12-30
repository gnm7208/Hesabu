import type { ContributionMethod } from "./types";

export interface MoneyDetails {
  paid_on: string;
  method: ContributionMethod;
  mpesa_code: string | null;
}

/** The answers given in components/group/MoneyFields.tsx. */
export function readMoneyFields(form: HTMLFormElement): MoneyDetails {
  const data = new FormData(form);
  return {
    paid_on: String(data.get("paid_on")),
    method: String(data.get("method")) as ContributionMethod,
    mpesa_code: String(data.get("mpesa_code") ?? "").trim().toUpperCase() || null,
  };
}
