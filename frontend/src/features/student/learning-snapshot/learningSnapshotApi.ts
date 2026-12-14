import client from "@/shared/api/client";
import type { LearningSnapshot } from "./types";

export const learningSnapshotApi = {
  /** The first read of a day saves today's plan, as the daily-plan read does. */
  get: async (signal?: AbortSignal): Promise<LearningSnapshot> =>
    (
      await client.get<LearningSnapshot>("/student/learning-snapshot", {
        signal,
      })
    ).data,
};
