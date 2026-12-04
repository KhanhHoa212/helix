import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { systemMonitoringApi } from "@/features/admin/api/systemMonitoringApi";

export const SYSTEM_MONITORING_QUERY_KEY = ["admin", "system-monitoring"] as const;

/**
 * One snapshot shared by the overview and the monitoring page, so moving between them shows the
 * numbers at once. Polling pauses while the tab is hidden (TanStack's default) and the last answer
 * stays on screen during a refresh, so numbers change in place instead of flashing a skeleton.
 */
export function useSystemMonitoring(refreshMs: number | false = 60_000) {
  return useQuery({
    queryKey: SYSTEM_MONITORING_QUERY_KEY,
    queryFn: ({ signal }) => systemMonitoringApi.get({ signal }),
    staleTime: 15_000,
    refetchInterval: refreshMs,
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  });
}
