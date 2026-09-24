import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  MutationResult,
  PagedResponse,
} from "@/shared/types/api";
import type {
  ClassDetail,
  ClassSessionSummary,
  ClassInput,
  ClassListParams,
  ClassRecord,
  MentorOption,
  RecurringScheduleInput,
} from "@/features/coordinator/types";

export const classesApi = {
  list: async (
    params: ClassListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassRecord>> =>
    (
      await client.get<PagedResponse<ClassRecord>>("/classes", {
        ...config,
        params,
      })
    ).data,
  get: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassDetail> =>
    (await client.get<ClassDetail>(`/classes/${id}`, config)).data,
  create: async (
    input: ClassInput,
    config: ApiRequestConfig = {},
  ): Promise<ClassRecord> =>
    (await client.post<ClassRecord>("/classes", input, config)).data,
  update: async (
    id: number,
    input: ClassInput,
    config: ApiRequestConfig = {},
  ): Promise<ClassRecord> =>
    (await client.put<ClassRecord>(`/classes/${id}`, { ...input, id }, config))
      .data,
  delete: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.delete<MutationResult>(`/classes/${id}`, config)).data,
  availableMentors: async (
    params: { classId?: number } = {},
    config: ApiRequestConfig = {},
  ): Promise<MentorOption[]> =>
    (
      await client.get<MentorOption[]>("/classes/available-mentors", {
        ...config,
        params,
      })
    ).data,
  assignMentor: async (
    id: number,
    mentorId: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassRecord> =>
    (
      await client.post<ClassRecord>(
        `/classes/${id}/assign-mentor`,
        { mentorId },
        config,
      )
    ).data,
  removeMentor: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassRecord> =>
    (await client.post<ClassRecord>(`/classes/${id}/remove-mentor`, {}, config))
      .data,
  generateSessions: async (
    id: number,
    input: RecurringScheduleInput,
    config: ApiRequestConfig = {},
  ): Promise<ClassSessionSummary[]> =>
    (
      await client.post<ClassSessionSummary[]>(
        `/classes/${id}/generate-sessions`,
        input,
        config,
      )
    ).data,
};
