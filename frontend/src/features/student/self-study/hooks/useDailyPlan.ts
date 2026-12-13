import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import type { DailyPlan } from "../types";

export const dailyPlanKey = ["self-study", "daily-plan"] as const;

/**
 * Today's plan. Never fatal: a server without the plan table answers "not ready" and an older one answers an error, and in both
 * cases the screens simply show no plan. What it says changes with every finished set, so it is read again on every visit.
 */
export function useDailyPlan(enabled = true) {
  const query = useQuery({
    queryKey: dailyPlanKey,
    queryFn: () => selfStudyApi.getDailyPlan(),
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
  const plan: DailyPlan | null = query.data?.ready ? query.data : null;
  return { plan, isPending: query.isPending };
}

/** Changes the daily goal and puts the plan the server answers with in place of the old one. */
export function useSetDailyGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (minutes: number) => selfStudyApi.setDailyGoal(minutes),
    onSuccess: (plan) => {
      queryClient.setQueryData(dailyPlanKey, plan);
      // The learning snapshot holds today's plan too (its key is spelled here, so this hook does not import the snapshot's).
      queryClient.setQueryData<{ dailyPlan: DailyPlan }>(
        ["learning-snapshot"],
        (snapshot) => (snapshot ? { ...snapshot, dailyPlan: plan } : snapshot),
      );
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });
}
