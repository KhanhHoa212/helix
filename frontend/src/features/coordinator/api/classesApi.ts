import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  MutationResult,
  PagedResponse,
} from "@/shared/types/api";
import type {
  ClassDetail,
  ClassSchedulePreview,
  ClassSchedulePreviewInput,
  ClassStudentProficiency,
  DuplicateClassInput,
  DuplicateClassResult,
  RebuildSessionsInput,
  RebuildSessionsResult,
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
  studentProficiency: async (
    classId: number,
    studentId: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassStudentProficiency> =>
    (
      await client.get<ClassStudentProficiency>(
        `/classes/${classId}/students/${studentId}/proficiency`,
        config,
      )
    ).data,
  create: async (
    input: ClassInput,
    config: ApiRequestConfig = {},
  ): Promise<ClassRecord> =>
    (await client.post<ClassRecord>("/classes", input, config)).data,
  duplicate: async (
    id: number,
    input: DuplicateClassInput,
    config: ApiRequestConfig = {},
  ): Promise<DuplicateClassResult> =>
    (
      await client.post<DuplicateClassResult>(
        `/classes/${id}/duplicate`,
        input,
        config,
      )
    ).data,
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
  archive: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.post<MutationResult>(`/classes/${id}/archive`, {}, config))
      .data,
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
  schedulePreview: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassSchedulePreview> =>
    (
      await client.get<ClassSchedulePreview>(
        `/classes/${id}/schedule-preview`,
        config,
      )
    ).data,
  rebuildSessions: async (
    id: number,
    input: RebuildSessionsInput,
    config: ApiRequestConfig = {},
  ): Promise<RebuildSessionsResult> =>
    (
      await client.post<RebuildSessionsResult>(
        `/classes/${id}/rebuild-sessions`,
        input,
        config,
      )
    ).data,
  previewScheduleChange: async (
    id: number,
    input: ClassSchedulePreviewInput,
    config: ApiRequestConfig = {},
  ): Promise<ClassSchedulePreview> =>
    (
      await client.post<ClassSchedulePreview>(
        `/classes/${id}/schedule-preview`,
        input,
        config,
      )
    ).data,
};
