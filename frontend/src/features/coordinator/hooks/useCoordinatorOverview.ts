import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { vietnamDate } from "@/features/coordinator/dashboard-preview/sampleData";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { useApiResource } from "@/shared/hooks/useApiResource";

export function useCoordinatorOverview() {
  return useApiResource((signal) => dashboardApi.overview({ signal }), [], {
    queryKey: coordinatorQueryKeys.programs.overview,
  });
}

export function useCoordinatorAgenda() {
  const { user } = useAuth();
  const [mode, setMode] = useState<"today" | "next">("today");
  const [now, setNow] = useState(() => new Date());
  const today = vietnamDate(now);
  const end = new Date(new Date(`${today}T00:00:00Z`).getTime() + 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  const query = useQuery({
    queryKey: ["sessions", "coordinator-agenda", user?.id, today, mode],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        {
          fromDate: today,
          toDate: mode === "today" ? today : end,
          status: "Upcoming",
          notStartedOnly: true,
          pageNumber: 1,
          pageSize: 5,
        },
        { signal },
      ),
    enabled: Boolean(user),
  });
  return {
    today,
    mode,
    setMode,
    refreshing: query.isFetching,
    refresh: () => {
      setNow(new Date());
      void query.refetch();
    },
    resource: {
      data: query.data,
      loading: query.isPending,
      error: query.isError,
      retry: () => {
        void query.refetch();
      },
    },
  };
}
