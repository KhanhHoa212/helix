import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  MutationResult,
  PagedResponse,
} from "@/shared/types/api";
import type {
  Course,
  CourseDetail,
  CourseInput,
  CourseListParams,
  DuplicateCourseInput,
  DuplicateCourseResult,
} from "@/features/coordinator/types";

export const coursesApi = {
  list: async (
    params: CourseListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Course>> =>
    (await client.get<PagedResponse<Course>>("/courses", { ...config, params }))
      .data,
  get: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<CourseDetail> =>
    (await client.get<CourseDetail>(`/courses/${id}`, config)).data,
  create: async (
    input: CourseInput,
    config: ApiRequestConfig = {},
  ): Promise<Course> =>
    (await client.post<Course>("/courses", input, config)).data,
  duplicate: async (
    id: number,
    input: DuplicateCourseInput,
    config: ApiRequestConfig = {},
  ): Promise<DuplicateCourseResult> =>
    (
      await client.post<DuplicateCourseResult>(
        `/courses/${id}/duplicate`,
        input,
        config,
      )
    ).data,
  update: async (
    id: number,
    input: CourseInput,
    config: ApiRequestConfig = {},
  ): Promise<Course> =>
    (await client.put<Course>(`/courses/${id}`, { ...input, id }, config)).data,
  archive: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.post<MutationResult>(`/courses/${id}/archive`, {}, config))
      .data,
  restore: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.post<MutationResult>(`/courses/${id}/restore`, {}, config))
      .data,
  deletePermanently: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.delete<MutationResult>(`/courses/${id}`, config)).data,
};
