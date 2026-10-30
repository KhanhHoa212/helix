import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { vietnamDate } from "@/features/coordinator/dashboard-preview/sampleData";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type { ClassSetupIssueFilter } from "@/features/coordinator/types/dashboard";

export function useCoordinatorOverview(
  setupIssue: ClassSetupIssueFilter = "All",
) {
  const query = useQuery({
    queryFn: ({ signal }) =>
      dashboardApi.overview({
        signal,
        params: { setupIssue, includeLegacyAnalytics: false },
      }),
    queryKey: [...coordinatorQueryKeys.programs.overview, setupIssue],
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data ?? null,
    error: query.error,
    loading: query.isPending || query.isPlaceholderData,
    refreshing: query.isFetching && !query.isPending,
    reload: () => void query.refetch(),
  };
}

export function useCoordinatorAgenda() {
  const { user } = useAuth();
  const [mode, setMode] = useState<"today" | "next">("today");
  const [now, setNow] = useState(() => new Date());
  const today = vietnamDate(now);
  const end = new Date(new Date(`${today}T00:00:00Z`).getTime() + 6 * 86400000)
    .toISOString()
    .slice(0, 10);
  const loadAgenda = (window: "today" | "next", signal: AbortSignal) =>
    sessionsApi.list(
      {
        fromDate: today,
        toDate: window === "today" ? today : end,
        status: "Upcoming",
        notStartedOnly: true,
        pageNumber: 1,
        pageSize: 5,
      },
      { signal },
    );
  const query = useQuery({
    queryKey: ["sessions", "coordinator-agenda", user?.id, today, mode],
    queryFn: ({ signal }) => loadAgenda(mode, signal),
    enabled: Boolean(user),
  });
  // Only request the next window when today's successful result is empty.
  // Reuse its cache when switching to Next 7 days.
  const showNextPreview =
    Boolean(user) &&
    mode === "today" &&
    query.isSuccess &&
    query.data.totalCount === 0;
  const next = useQuery({
    queryKey: ["sessions", "coordinator-agenda", user?.id, today, "next"],
    queryFn: ({ signal }) => loadAgenda("next", signal),
    enabled: showNextPreview,
  });
  return {
    today,
    mode,
    setMode,
    refreshing: query.isFetching || (showNextPreview && next.isFetching),
    nextSession:
      showNextPreview && !next.isError ? next.data?.items[0] : undefined,
    nextLoading: showNextPreview && next.isPending && next.isFetching,
    refresh: () => {
      setNow(new Date());
      void query.refetch();
      if (showNextPreview) void next.refetch();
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
