import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { roleMonitoringApi } from "@/features/role-monitoring/api/roleMonitoringApi";

export const ROLE_MONITORING_QUERY_KEY = ["role-monitoring"] as const;

/**
 * Same polling rules as the admin page: pauses while the tab is hidden and keeps the last answer on screen during a
 * refresh, so numbers change in place. The key has no role in it because the server answers for the signed-in account
 * and the cache is cleared on sign-out.
 */
export function useRoleMonitoring(refreshMs: number | false = 60_000) {
  return useQuery({
    queryKey: ROLE_MONITORING_QUERY_KEY,
    queryFn: ({ signal }) => roleMonitoringApi.get({ signal }),
    staleTime: 15_000,
    refetchInterval: refreshMs,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}
