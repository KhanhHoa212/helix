import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import { createMonitoringApi } from "@/features/monitoring/api";
export const dashboardApi = {
  ...createMonitoringApi(),
  overview: async (
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorOverview> =>
    (await client.get<CoordinatorOverview>("/coordinatordashboard", config))
      .data,
};
