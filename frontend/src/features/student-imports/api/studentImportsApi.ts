import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ImportBatchDetail,
  ImportBatchListParams,
  ImportBatchSummary,
  ImportValidationResult,
  SubmitImportBatchInput,
} from "@/features/student-imports/types";

const root = "/student-imports";

export const studentImportsApi = {
  template: async (config: ApiRequestConfig = {}): Promise<Blob> =>
    (
      await client.get<Blob>(`${root}/template`, {
        ...config,
        responseType: "blob",
      })
    ).data,
  validate: async (
    file: File,
    config: ApiRequestConfig = {},
  ): Promise<ImportValidationResult> => {
    const data = new FormData();
    data.append("file", file);
    return (
      await client.post<ImportValidationResult>(
        `${root}/validate`,
        data,
        config,
      )
    ).data;
  },
  submit: async (input: SubmitImportBatchInput): Promise<ImportBatchSummary> =>
    (await client.post<ImportBatchSummary>(`${root}/submit`, input)).data,
  list: async (
    params: ImportBatchListParams,
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ImportBatchSummary>> =>
    (
      await client.get<PagedResponse<ImportBatchSummary>>(root, {
        ...config,
        params,
      })
    ).data,
  detail: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ImportBatchDetail> =>
    (await client.get<ImportBatchDetail>(`${root}/${id}`, config)).data,
  approve: async (
    id: number,
    expectedUpdatedAt: string,
    updateExistingProfiles: boolean = false,
  ): Promise<ImportBatchDetail> =>
    (
      await client.post<ImportBatchDetail>(`${root}/${id}/approve`, {
        expectedUpdatedAt,
        updateExistingProfiles,
      })
    ).data,
  reject: async (
    id: number,
    expectedUpdatedAt: string,
    rejectionReason: string,
  ): Promise<ImportBatchDetail> =>
    (
      await client.post<ImportBatchDetail>(`${root}/${id}/reject`, {
        expectedUpdatedAt,
        rejectionReason,
      })
    ).data,
  cancel: async (
    id: number,
    expectedUpdatedAt: string,
  ): Promise<ImportBatchDetail> =>
    (
      await client.post<ImportBatchDetail>(`${root}/${id}/cancel`, {
        expectedUpdatedAt,
      })
    ).data,
  enroll: async (
    id: number,
    data: { classId: number; studentUserIds?: number[] },
  ): Promise<{
    batchId: number;
    classId: number;
    className: string;
    enrolledCount: number;
    alreadyEnrolledCount: number;
    totalActiveInClass: number;
    classCapacity: number;
  }> =>
    (
      await client.post<{
        batchId: number;
        classId: number;
        className: string;
        enrolledCount: number;
        alreadyEnrolledCount: number;
        totalActiveInClass: number;
        classCapacity: number;
      }>(`${root}/${id}/enroll`, data)
    ).data,
};
