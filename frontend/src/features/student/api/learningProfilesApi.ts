import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  LearningProfile,
  LearningProfileInput,
  LearningProfileUpdateResult,
} from "@/features/student/types";

export const learningProfilesApi = {
  getMine: async (
    config: ApiRequestConfig = {},
  ): Promise<LearningProfile | null> =>
    (await client.get<LearningProfile | null>("/learningprofiles/me", config))
      .data,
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
