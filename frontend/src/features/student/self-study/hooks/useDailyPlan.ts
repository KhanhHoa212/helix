import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "@/shared/utils/toast";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { selfStudyApi } from "../api/selfStudyApi";
import {
  readSessionSize,
  rememberSessionSize,
  sessionSizeForGoal,
  type SessionSize,
} from "../sessionSize";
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

/**
 * The size of a new Grammar or Vocabulary set: from today's goal as the screens already hold it (the learning snapshot, else the
 * plan), and remembered on this device for a practice screen opened directly; before either has loaded, the size remembered last.
 * Every place that starts a set asks here, so they cannot disagree.
 */
export function nextSessionSize(queryClient: QueryClient): SessionSize {
  const goalMinutes =
    queryClient.getQueryData<{ dailyPlan?: DailyPlan }>(["learning-snapshot"])
      ?.dailyPlan?.goalMinutes ??
    queryClient.getQueryData<DailyPlan>(dailyPlanKey)?.goalMinutes;
  const size = readSessionSize(goalMinutes);
  rememberSessionSize(size);
  return size;
}

/** Changes the daily goal and puts the plan the server answers with in place of the old one. */
export function useSetDailyGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (minutes: number) => selfStudyApi.setDailyGoal(minutes),
    onSuccess: (plan) => {
      rememberSessionSize(sessionSizeForGoal(plan.goalMinutes));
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
