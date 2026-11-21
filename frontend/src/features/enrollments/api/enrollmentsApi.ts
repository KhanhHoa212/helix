import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ClassEnrollment,
  GetEnrollmentsParams,
  TransferTarget,
  TransferTargetsParams,
} from "@/features/enrollments/types";

const root = "/enrollments";

export const enrollmentsApi = {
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
  /** Removes a student from a class; the enrollment becomes Dropped and history is kept. */
  drop: async (
    studentId: number,
    classId: number,
    reason?: string,
  ): Promise<void> => {
    await client.post(`${root}/drop`, {
      studentId,
      classId,
      reason: reason?.trim() || undefined,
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
};
