import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import type { ContributionMethod, Payout } from "../lib/types";

export interface StartRoundInput {
  member_ids: string[];
  start_on: string;
  amount_cents: number;
}

export interface MarkPayoutInput {
  payoutId: string;
  paid_on: string | null;
  method?: ContributionMethod;
  mpesa_code?: string | null;
}

const key = (groupId: string) => ["groups", groupId, "payouts"];

export function usePayouts(groupId: string) {
  return useQuery({
    queryKey: key(groupId),
    queryFn: () => api.get<Payout[]>(`/groups/${groupId}/payouts`),
    enabled: groupId !== "",
  });
}

function usePayoutMutation<T>(groupId: string, mutationFn: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    // Also after a failure: a refused reorder means this list is out of date.
    onSettled: () => queryClient.invalidateQueries({ queryKey: key(groupId) }),
  });
}

export const useStartRound = (groupId: string) =>
  usePayoutMutation(groupId, (input: StartRoundInput) =>
    api.post(`/groups/${groupId}/payouts/round`, input),
  );

export const useReorderPayouts = (groupId: string) =>
  usePayoutMutation(groupId, (payoutIds: string[]) =>
    api.put(`/groups/${groupId}/payouts/order`, { payout_ids: payoutIds }),
  );

export const useMarkPayout = (groupId: string) =>
  usePayoutMutation(groupId, ({ payoutId, ...input }: MarkPayoutInput) =>
    api.patch(`/groups/${groupId}/payouts/${payoutId}`, input),
  );

export const useCancelRound = (groupId: string) =>
  usePayoutMutation(groupId, () => api.delete(`/groups/${groupId}/payouts/waiting`));
