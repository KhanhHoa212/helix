import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type { ClassResults, Grade, GradeInput } from "@/features/grades/types";

export const gradesApi = {
  classResults: async (
    classId: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassResults> =>
    (
      await client.get<ClassResults>(
        `/grades/classes/${classId}/results`,
        config,
      )
    ).data,
  comments: async (
    submissionId: number,
    pageNumber: number,
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<SubmissionComment>> =>
    (
      await client.get<PagedResponse<SubmissionComment>>(
        `/grades/submissions/${submissionId}/comments`,
        { ...config, params: { pageNumber, pageSize: 10 } },
      )
    ).data,
  postComment: async (
    submissionId: number,
    text: string,
  ): Promise<SubmissionComment> =>
    (
      await client.post<SubmissionComment>(
        `/grades/submissions/${submissionId}/comments`,
        { text },
      )
    ).data,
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

export interface SubmissionComment {
  id: number;
  userId: number;
  authorName: string;
  authorRole: "Mentor" | "Student";
  text: string;
  createdAt: string;
}
