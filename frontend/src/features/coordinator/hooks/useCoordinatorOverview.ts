import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { dashboardApi } from "@/features/coordinator/api/dashboardApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { vietnamDate } from "@/features/coordinator/dashboard-preview/sampleData";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import type {
  ClassSetupIssueFilter,
  CoordinatorOverview,
} from "@/features/coordinator/types/dashboard";

function readCachedOverview(key: string | null) {
  if (!key) return null;
  try {
    const raw = sessionStorage.getItem(key);
    const parsed = raw
      ? (JSON.parse(raw) as { savedAt: number; data: CoordinatorOverview })
      : null;
    return parsed && typeof parsed.data?.asOfUtc === "string" ? parsed : null;
  } catch {
    return null;
  }
}

function writeCachedOverview(
  key: string | null,
  data: CoordinatorOverview,
  savedAt: number,
) {
  if (!key) return;
  try {
    sessionStorage.setItem(key, JSON.stringify({ savedAt, data }));
  } catch {
    // Storage quota or private browsing only costs instant initial hydration.
  }
}

export function useCoordinatorOverview(
  setupIssue: ClassSetupIssueFilter = "All",
) {
  const { user } = useAuth();
  const storageKey = user?.id
    ? `helix:coordinator-overview:${user.id}:${setupIssue}`
    : null;
  const saved = useMemo(() => readCachedOverview(storageKey), [storageKey]);

  const query = useQuery({
    queryFn: async ({ signal }) => {
      const data = await dashboardApi.overview({
        signal,
        params: { setupIssue, includeLegacyAnalytics: false },
      });
      writeCachedOverview(storageKey, data, Date.now());
      return data;
    },
    queryKey: [...coordinatorQueryKeys.programs.overview, setupIssue],
    placeholderData: keepPreviousData,
    initialData: saved?.data,
    initialDataUpdatedAt: saved?.savedAt,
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

  // Fetch the 7-day upcoming window in a single request instead of a 2-step today -> next waterfall.
  const query = useQuery({
    queryKey: ["sessions", "coordinator-agenda", user?.id, today, "week"],
    queryFn: ({ signal }) =>
      sessionsApi.list(
        {
          fromDate: today,
          toDate: end,
          status: "Upcoming",
          notStartedOnly: true,
          pageNumber: 1,
          pageSize: 50,
        },
        { signal },
      ),
    enabled: Boolean(user),
  });

  const derived = useMemo(() => {
    const raw = query.data;
    if (!raw) return undefined;
    if (mode === "next") {
      return {
        ...raw,
        items: raw.items.slice(0, 5),
      };
    }
    const todayItems = raw.items.filter((item) => item.sessionDate === today);
    return {
      ...raw,
      items: todayItems.slice(0, 5),
      totalCount: todayItems.length,
    };
  }, [mode, query.data, today]);

  const nextSession =
    mode === "today" && query.isSuccess && (derived?.totalCount ?? 0) === 0
      ? query.data.items[0]
      : undefined;

  return {
    today,
    mode,
    setMode,
    refreshing: query.isFetching,
    nextSession,
    nextLoading: false,
    refresh: () => {
      setNow(new Date());
      void query.refetch();
    },
    resource: {
      data: derived,
      loading: query.isPending,
      error: query.isError,
      retry: () => {
        void query.refetch();
      },
    },
  };
}
