import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { Grade, GradeInput } from "@/features/grades/types";

export const gradesApi = {
  history: async (
    submissionId: number,
    config: ApiRequestConfig = {},
  ): Promise<Grade[]> =>
    (
      await client.get<Grade[]>(
        `/grades/submissions/${submissionId}/history`,
        config,
      )
    ).data,
  grade: async (
    submissionId: number,
    input: GradeInput,
    config: ApiRequestConfig = {},
  ): Promise<Grade> =>
    (
      await client.post<Grade>(
        `/grades/submissions/${submissionId}`,
        input,
        config,
      )
    ).data,
  returnResult: async (
    submissionId: number,
    expectedSubmissionUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Grade> =>
    (
      await client.post<Grade>(
        `/grades/submissions/${submissionId}/return`,
        { expectedSubmissionUpdatedAt },
        config,
      )
    ).data,
};
