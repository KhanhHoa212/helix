import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ClassLookupItem,
  LearningLevelOption,
  LookupOption,
  ScheduleOption,
  SkillArea,
} from "@/features/lookups/types";

export const lookupsApi = {
  learningLevels: async (
    config: ApiRequestConfig = {},
  ): Promise<LearningLevelOption[]> =>
    (
      await client.get<LearningLevelOption[]>(
        "/lookups/learning-levels",
        config,
      )
    ).data,
  deviceOptions: async (
    config: ApiRequestConfig = {},
  ): Promise<LookupOption[]> =>
    (await client.get<LookupOption[]>("/lookups/device-options", config)).data,
  scheduleOptions: async (
    config: ApiRequestConfig = {},
  ): Promise<ScheduleOption[]> =>
    (await client.get<ScheduleOption[]>("/lookups/schedule-options", config))
      .data,
  skillAreas: async (config: ApiRequestConfig = {}): Promise<SkillArea[]> =>
    (await client.get<SkillArea[]>("/skillareas", config)).data,
  classes: async (
    params: {
      pageSize?: number;
      pageNumber?: number;
      courseId?: number;
      search?: string;
    } = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassLookupItem>> =>
    (
      await client.get<PagedResponse<ClassLookupItem>>("/classes", {
        ...config,
        params,
      })
    ).data,
};
