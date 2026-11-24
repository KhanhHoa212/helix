import client from "@/shared/api/client";
import { apiErrorFromBlobResponse } from "@/shared/api/apiError";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ImportBatchDetail,
  ImportBatchListParams,
  ImportBatchSummary,
  ImportValidationResult,
  ReviewImportBatchInput,
  SubmitImportBatchInput,
} from "@/features/student-imports/types";

const root = "/student-imports";

export const studentImportsApi = {
  template: async (config: ApiRequestConfig = {}): Promise<Blob> => {
    try {
      return (
        await client.get<Blob>(`${root}/template`, {
          ...config,
          responseType: "blob",
        })
      ).data;
    } catch (error) {
      throw await apiErrorFromBlobResponse(error);
    }
  },
  /** Import template pre-filled with the batch's rejected students. */
  rejectedRows: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<Blob> => {
    try {
      return (
        await client.get<Blob>(`${root}/${id}/rejected-rows`, {
          ...config,
          responseType: "blob",
        })
      ).data;
    } catch (error) {
      throw await apiErrorFromBlobResponse(error);
    }
  },
  validate: async (
    file: File,
    classId?: number | null,
    config: ApiRequestConfig = {},
  ): Promise<ImportValidationResult> => {
    const data = new FormData();
    data.append("file", file);
    if (classId) {
      data.append("classId", String(classId));
    }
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
  review: async (
    id: number,
    input: ReviewImportBatchInput,
  ): Promise<ImportBatchDetail> =>
    (await client.post<ImportBatchDetail>(`${root}/${id}/review`, input)).data,
  cancel: async (
    id: number,
    expectedUpdatedAt: string,
  ): Promise<ImportBatchDetail> =>
    (
      await client.post<ImportBatchDetail>(`${root}/${id}/cancel`, {
        expectedUpdatedAt,
      })
    ).data,
};
