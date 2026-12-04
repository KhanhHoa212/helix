import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AiFeature,
  AiFeatureReport,
  AiFeatureUserUsage,
  AiReportOverview,
} from "@/features/admin/types/aiReports";

export const aiReportKeys = {
  all: ["ai-reports"] as const,
  overview: (days: number) => ["ai-reports", "overview", days] as const,
  feature: (feature: AiFeature, days: number) =>
    ["ai-reports", "feature", feature, days] as const,
  users: (feature: AiFeature, days: number, page: number, size: number) =>
    ["ai-reports", "users", feature, days, page, size] as const,
};

export const aiReportsApi = {
  getOverview: async (
    days: number,
    config: ApiRequestConfig = {},
  ): Promise<AiReportOverview> =>
    (
      await client.get<AiReportOverview>("/ai-reports", {
        ...config,
        params: { days },
      })
    ).data,
  getFeature: async (
    feature: AiFeature,
    days: number,
    config: ApiRequestConfig = {},
  ): Promise<AiFeatureReport> =>
    (
      await client.get<AiFeatureReport>(`/ai-reports/${feature}`, {
        ...config,
        params: { days },
      })
    ).data,
  getFeatureUsers: async (
    feature: AiFeature,
    params: { days: number; pageNumber: number; pageSize: number },
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AiFeatureUserUsage>> =>
    (
      await client.get<PagedResponse<AiFeatureUserUsage>>(
        `/ai-reports/${feature}/users`,
        { ...config, params },
      )
    ).data,
};
