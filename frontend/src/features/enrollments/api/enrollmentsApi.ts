import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ClassEnrollment,
  BatchEnrollmentPreview,
  BatchEnrollmentResult,
  EnrollBatchRequest,
  GetEnrollmentsParams,
  TransferTarget,
  TransferTargetsParams,
} from "@/features/enrollments/types";

const root = "/enrollments";

export const enrollmentsApi = {
  previewBatch: async (
    batchId: number,
    classId: number,
    config: ApiRequestConfig = {},
  ): Promise<BatchEnrollmentPreview> =>
    (
      await client.get<BatchEnrollmentPreview>(
        `/student-imports/${batchId}/enrollment-preview`,
        { ...config, params: { classId } },
      )
    ).data,
  transferTargets: async (
    params: TransferTargetsParams,
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<TransferTarget>> =>
    (
      await client.get<PagedResponse<TransferTarget>>(
        `${root}/transfer-targets`,
        { ...config, params },
      )
    ).data,
  transfer: async (
    studentId: number,
    sourceClassId: number,
    targetClassId: number,
  ): Promise<void> => {
    await client.post(`${root}/transfer`, {
      studentId,
      sourceClassId,
      targetClassId,
    });
  },
  getEnrollments: async (
    params: GetEnrollmentsParams,
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassEnrollment>> =>
    (
      await client.get<PagedResponse<ClassEnrollment>>(root, {
        ...config,
        params,
      })
    ).data,

  enrollBatchStudents: async (
    batchId: number,
    data: EnrollBatchRequest,
  ): Promise<BatchEnrollmentResult> =>
    (
      await client.post<BatchEnrollmentResult>(
        `/student-imports/${batchId}/enroll`,
        data,
      )
    ).data,
};
