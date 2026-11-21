import client from "@/shared/api/client";
import { ApiError, isAxiosError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AuditLog,
  AuditLogDto,
  AuditLogParams,
  ExportAuditLogsParams,
  GetAuditLogsParams,
} from "@/features/admin/types";

export type ExportProgressHandler = (percent: number | null) => void;

export const auditApi = {
  list: async (
    params: AuditLogParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AuditLog>> =>
    (
      await client.get<PagedResponse<AuditLog>>("/auditlogs", {
        ...config,
        params: {
          actorUserId: params.actorUserId || undefined,
          action: params.action?.trim() || undefined,
          entityType: params.entityType?.trim() || undefined,
          from: params.from || undefined,
          to: params.to || undefined,
          searchTerm: params.searchTerm?.trim() || undefined,
          pageNumber: params.pageNumber || 1,
          pageSize: params.pageSize || DEFAULT_PAGE_SIZE,
        },
      })
    ).data,
  getAuditLogs: async (
    params: GetAuditLogsParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<AuditLogDto>> =>
    auditApi.list(
      {
        actorUserId: params.actorUserId,
        action: params.action,
        entityType: params.entityType,
        from: params.from,
        to: params.to,
        searchTerm: params.searchTerm,
        pageNumber: params.pageNumber,
        pageSize: params.pageSize,
      },
      config,
    ),
  exportAuditLogs: async (
    params: ExportAuditLogsParams = {},
    config: Omit<ApiRequestConfig, "onDownloadProgress" | "responseType"> & {
      onDownloadProgress?: ExportProgressHandler;
    } = {},
  ): Promise<{ blob: Blob; fileName: string }> => {
    const { onDownloadProgress, ...rest } = config;
    let response;
    try {
      response = await client.get<Blob>("/auditlogs/export", {
        ...rest,
        responseType: "blob",
        params: {
          actorUserId: params.actorUserId || undefined,
          action: params.action?.trim() || undefined,
          entityType: params.entityType?.trim() || undefined,
          from: params.from || undefined,
          to: params.to || undefined,
          searchTerm: params.searchTerm?.trim() || undefined,
          format: params.format || undefined,
        },
        onDownloadProgress: onDownloadProgress
          ? (event) => {
              const total = event.total ?? 0;
              onDownloadProgress(
                total > 0 ? Math.round((event.loaded / total) * 100) : null,
              );
            }
          : undefined,
      });
    } catch (error) {
      // Error payloads arrive as Blobs under responseType: "blob" — decode
      // them so server messages (cap/gate/validation) still reach the toast.
      if (isAxiosError(error) && error.response?.data instanceof Blob) {
        throw await apiErrorFromBlob(
          error.response.status,
          error.response.data,
        );
      }
      throw error;
    }
    const disposition = response.headers?.["content-disposition"] as unknown as
      | string
      | undefined;
    const fileName =
      (disposition
        ? /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/.exec(disposition)?.[1]
        : undefined
      )
        ?.replace(/['"]/g, "")
        ?.trim() ||
      `helix_audit_report_${new Date().toISOString().slice(0, 10)}.${params.format === "xlsx" ? "xlsx" : "csv"}`;
    return { blob: response.data, fileName };
  },
};

async function apiErrorFromBlob(status: number, blob: Blob): Promise<ApiError> {
  const fallback = "Export failed. Please try again.";
  try {
    const parsed = JSON.parse(await blob.text()) as {
      message?: string;
      title?: string;
      code?: string;
      errors?: Record<string, string[] | string>;
    };
    const fieldErrors: Record<string, string[]> = parsed.errors
      ? Object.fromEntries(
          Object.entries(parsed.errors).map(([key, value]) => [
            key,
            Array.isArray(value) ? value.map(String) : [String(value)],
          ]),
        )
      : {};
    const firstFieldError = Object.values(fieldErrors).flat()[0];
    return new ApiError({
      message: firstFieldError || parsed.message || fallback,
      status,
      title: parsed.title || "",
      fieldErrors,
      code: parsed.code || "",
    });
  } catch {
    return new ApiError({ message: fallback, status });
  }
}
