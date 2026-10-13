import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ClassEnrollment,
  BatchEnrollmentResult,
  EnrollBatchRequest,
  GetEnrollmentsParams,
} from "@/features/enrollments/types";

const root = "/enrollments";

export const enrollmentsApi = {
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
