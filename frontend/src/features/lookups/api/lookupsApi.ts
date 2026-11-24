import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type { ClassLookupItem, SkillArea } from "@/features/lookups/types";

export const lookupsApi = {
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
