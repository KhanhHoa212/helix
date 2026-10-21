import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  LearningProfile,
  LearningProfileInput,
  LearningProfileUpdateResult,
} from "@/features/student/types";

import { normalizeApiError } from "@/shared/api/apiError";

export const learningProfilesApi = {
  getMine: async (
    config: ApiRequestConfig = {},
  ): Promise<LearningProfile | null> => {
    try {
      return (
        await client.get<LearningProfile | null>("/learningprofiles/me", config)
      ).data;
    } catch (error: unknown) {
      const apiError = normalizeApiError(error);
      if (apiError.status === 404) {
        return null;
      }
      throw apiError;
    }
  },
  updateMine: async (
    input: LearningProfileInput,
    config: ApiRequestConfig = {},
  ): Promise<LearningProfileUpdateResult> =>
    (
      await client.put<LearningProfileUpdateResult>(
        "/learningprofiles/me",
        input,
        config,
      )
    ).data,
};
