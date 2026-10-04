import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import type {
  CoordinatorOperations,
  CoordinatorLearning,
  CoordinatorStudentEvidence,
  MonitoringParams,
} from "@/features/coordinator/types/monitoring";

export const dashboardApi = {
  learning: async (
    params: MonitoringParams,
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorLearning> =>
    (
      await client.get<CoordinatorLearning>("/coordinatordashboard/learning", {
        ...config,
        params,
      })
    ).data,
  students: async (
    params: MonitoringParams,
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorStudentEvidence> =>
    (
      await client.get<CoordinatorStudentEvidence>(
        "/coordinatordashboard/students",
        { ...config, params },
      )
    ).data,
  operations: async (
    params: MonitoringParams,
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorOperations> =>
    (
      await client.get<CoordinatorOperations>(
        "/coordinatordashboard/operations",
        { ...config, params },
      )
    ).data,
  overview: async (
    config: ApiRequestConfig = {},
  ): Promise<CoordinatorOverview> =>
    (await client.get<CoordinatorOverview>("/coordinatordashboard", config))
      .data,
};
