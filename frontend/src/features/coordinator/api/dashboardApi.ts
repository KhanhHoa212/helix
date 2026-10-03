import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { CoordinatorOverview } from "@/features/coordinator/types";

export const dashboardApi = {
  overview: async (
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorOverview> =>
    (await client.get<CoordinatorOverview>("/coordinatordashboard", config))
      .data,
};
