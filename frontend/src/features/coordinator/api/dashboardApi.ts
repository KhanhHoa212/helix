import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import type {
  CoordinatorOperations,
  CoordinatorLearning,
  CoordinatorStudentEvidence,
  MonitoringParams,
} from "@/features/coordinator/types/monitoring";
import type { MonitoringAudience } from "@/features/coordinator/components/monitoring/monitoringAudience";

/** Coordinators read every class; mentors read the same evidence for the classes they teach. */
const learningBase = (audience: MonitoringAudience) =>
  audience === "mentor"
    ? "/mentordashboard"
    : audience === "hopeSchool"
      ? "/hopeschooldashboard"
      : "/coordinatordashboard";

export const dashboardApi = {
  learning: async (
    params: MonitoringParams,
    config: ApiRequestConfig = {},
    audience: MonitoringAudience = "coordinator",
  ): Promise<CoordinatorLearning> =>
    (
      await client.get<CoordinatorLearning>(
        `${learningBase(audience)}/learning`,
        { ...config, params },
      )
    ).data,
  students: async (
    params: MonitoringParams,
    config: ApiRequestConfig = {},
    audience: MonitoringAudience = "coordinator",
  ): Promise<CoordinatorStudentEvidence> =>
    (
      await client.get<CoordinatorStudentEvidence>(
        `${learningBase(audience)}/students`,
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
