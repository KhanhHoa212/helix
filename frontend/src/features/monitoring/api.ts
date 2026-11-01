import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  CoordinatorOperations,
  CoordinatorLearning,
  CoordinatorStudentEvidence,
  MonitoringParams,
  MonitoringEvidence,
} from "./types";
export const createMonitoringApi = (hope = false) => {
  const base = hope ? "/hopemonitoring" : "/coordinatordashboard";
  return {
    options: async (
      params: MonitoringParams & {
        kind: "program" | "course" | "class";
        selectedId?: number;
      },
      config: ApiRequestConfig = {},
    ) =>
      (
        await client.get<
          import("@/shared/types/api").PagedResponse<{
            id: number;
            name: string;
            detail?: string | null;
          }>
        >(`${base}/options`, { ...config, params })
      ).data,
    evidence: async (
      params: MonitoringParams & {
        kind: "attendance" | "assignments";
        sessionId?: number;
      },
      config: ApiRequestConfig = {},
    ): Promise<MonitoringEvidence> =>
      (
        await client.get<MonitoringEvidence>(`${base}/evidence`, {
          ...config,
          params,
        })
      ).data,
    insight: async (
      params: MonitoringParams & {
        kind: import("./types").MonitoringInsightKind;
        mentorId?: number;
        sessionPageNumber?: number;
      },
      config: ApiRequestConfig = {},
    ) =>
      (
        await client.get<import("./types").MonitoringInsight>(
          `${base}/insights`,
          { ...config, params },
        )
      ).data,
    learning: async (
      params: MonitoringParams,
      config: ApiRequestConfig = {},
    ): Promise<CoordinatorLearning> =>
      (
        await client.get<CoordinatorLearning>(`${base}/learning`, {
          ...config,
          params,
        })
      ).data,
    students: async (
      params: MonitoringParams,
      config: ApiRequestConfig = {},
    ): Promise<CoordinatorStudentEvidence> =>
      (
        await client.get<CoordinatorStudentEvidence>(`${base}/students`, {
          ...config,
          params,
        })
      ).data,
    operations: async (
      params: MonitoringParams,
      config: ApiRequestConfig = {},
    ): Promise<CoordinatorOperations> =>
      (
        await client.get<CoordinatorOperations>(`${base}/operations`, {
          ...config,
          params,
        })
      ).data,
    reportLimits: async (config: ApiRequestConfig = {}) =>
      (
        await client.get<{
          maxRows: number;
          maxEvidence: number;
          maxFileSizeBytes: number;
          retentionHours: number;
        }>(`${base}/reports/limits`, config)
      ).data,
    gradingQueue: async (
      params: MonitoringParams & { mentorId?: number; state?: string },
      config: ApiRequestConfig = {},
    ) =>
      (
        await client.get<{
          asOfUtc: string;
          rows: import("@/shared/types/api").PagedResponse<
            import("./types").MonitoringQueueRow
          >;
        }>(`${base}/grading-queue`, { ...config, params })
      ).data,
    createReport: async (
      scope: MonitoringParams,
      view: string,
      language: string,
      includeEvidence: boolean,
    ) =>
      (
        await client.post<import("./reports").ReportPreview>(
          `${base}/reports`,
          { ...scope, view, language, includeEvidence },
        )
      ).data,
    report: async (id: string, table?: string, pageNumber = 1) =>
      (
        await client.get<import("./reports").ReportPreview>(
          `${base}/reports/${id}`,
          { params: { table, pageNumber, pageSize: 20 } },
        )
      ).data,
    downloadReport: async (id: string, format: "xlsx" | "csv") =>
      (
        await client.get<{ url: string }>(`${base}/reports/${id}`, {
          params: { format },
        })
      ).data,
  };
};
