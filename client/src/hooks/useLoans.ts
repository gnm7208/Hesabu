import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { ContributionMethod, Loan } from "../lib/types";

export interface CreateLoanInput {
  group_member_id: string;
  principal_cents: number;
  monthly_rate_bps: number;
  term_months: number;
  issued_on: string;
  note: string | null;
}

export interface RepaymentInput {
  loanId: string;
  amount_cents: number;
  paid_on: string;
  method: ContributionMethod;
  mpesa_code: string | null;
}

const key = (groupId: string) => ["groups", groupId, "loans"];

export function useLoans(groupId: string) {
  return useQuery({
    queryKey: key(groupId),
    queryFn: () => api.get<Loan[]>(`/groups/${groupId}/loans`),
    enabled: groupId !== "",
  });
}

function useLoanMutation<T>(groupId: string, mutationFn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => queryClient.invalidateQueries({ queryKey: key(groupId) }),
  });
}

export const useCreateLoan = (groupId: string) =>
  useLoanMutation(groupId, (input: CreateLoanInput) => api.post(`/groups/${groupId}/loans`, input));

export const useDeleteLoan = (groupId: string) =>
  useLoanMutation(groupId, (loanId: string) => api.delete(`/groups/${groupId}/loans/${loanId}`));

export const useAddRepayment = (groupId: string) =>
  useLoanMutation(groupId, ({ loanId, ...input }: RepaymentInput) =>
    api.post(`/groups/${groupId}/loans/${loanId}/repayments`, input),
  );

export const useDeleteRepayment = (groupId: string) =>
  useLoanMutation(groupId, ({ loanId, repaymentId }: { loanId: string; repaymentId: string }) =>
    api.delete(`/groups/${groupId}/loans/${loanId}/repayments/${repaymentId}`),
  );
