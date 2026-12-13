import { useEffect } from "react";
import {
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import {
  DATABASE_BUSY_RETRY_DELAY,
  shouldRetryDatabaseBusy,
} from "@/shared/api/apiError";
import { dailyPlanKey } from "@/features/student/self-study/hooks/useDailyPlan";
import { learningSnapshotApi } from "./learningSnapshotApi";
import type { LearningSnapshot } from "./types";

export const learningSnapshotKey = ["learning-snapshot"] as const;

/** The keys the snapshot's parts are also kept under, for the components and screens that read them on their own. */
const recommendationsKey = ["self-study", "overview"] as const;
const placementAvailabilityKey = [
  "adaptive-placement",
  "availability",
] as const;
const aiContextKey = ["ai-practice", "context"] as const;

/**
 * Puts the snapshot's parts under the keys other components read them by, with the snapshot's time: a component inside the Hub, the
 * overview or the profile then shows the same values without reading them again, and nothing on screen disagrees.
 */
export function seedLearningCaches(
  queryClient: QueryClient,
  snapshot: LearningSnapshot,
  updatedAt = Date.now(),
) {
  queryClient.setQueryData(recommendationsKey, snapshot.recommendations, {
    updatedAt,
  });
  queryClient.setQueryData(dailyPlanKey, snapshot.dailyPlan, { updatedAt });
  if (snapshot.placement)
    queryClient.setQueryData(placementAvailabilityKey, snapshot.placement, {
      updatedAt,
    });
}

const startsWith = (key: QueryKey, prefix: readonly unknown[]) =>
  prefix.every((part, index) => key[index] === part);

/** A key whose data the snapshot also holds: when one is marked stale (an activity ended), so is the snapshot. */
const isLearningKey = (key: QueryKey) =>
  startsWith(key, recommendationsKey) ||
  startsWith(key, dailyPlanKey) ||
  startsWith(key, placementAvailabilityKey) ||
  startsWith(key, aiContextKey);

/** Marks the snapshot stale (and reads it again where a screen shows it). */
export function refreshLearning(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: learningSnapshotKey });
}

/**
 * The learning snapshot the Learning Hub, the overview and the profile read: skills, topics to review, recommendations, today's plan,
 * the placement state and the study streak, in one request. Read again on every visit, as today's plan always was.
 *
 * Activities mark the keys they change stale (`["self-study", ...]`, `["ai-practice", "context"]`, the placement availability); while a
 * screen shows the snapshot, any of those marks the snapshot stale too, so a finished activity shows on every screen at once without
 * each activity having to know about the snapshot.
 */
export function useLearningSnapshot(enabled = true) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    // One refresh for a burst: invalidating ["self-study"] marks several keys at once.
    let scheduled = false;
    return queryClient.getQueryCache().subscribe((event) => {
      if (
        scheduled ||
        event.type !== "updated" ||
        event.action.type !== "invalidate" ||
        !isLearningKey(event.query.queryKey)
      )
        return;
      scheduled = true;
      queueMicrotask(() => {
        scheduled = false;
        void refreshLearning(queryClient);
      });
    });
  }, [enabled, queryClient]);

  return useQuery({
    queryKey: learningSnapshotKey,
    queryFn: async ({ signal }) => {
      const snapshot = await learningSnapshotApi.get(signal);
      seedLearningCaches(queryClient, snapshot);
      return snapshot;
    },
    enabled,
    staleTime: 0,
    retry: shouldRetryDatabaseBusy,
    retryDelay: DATABASE_BUSY_RETRY_DELAY,
  });
}
