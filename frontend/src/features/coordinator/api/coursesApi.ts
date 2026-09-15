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
  update: async (
    id: number,
    input: CourseInput,
    config: ApiRequestConfig = {},
  ): Promise<Course> =>
    (await client.put<Course>(`/courses/${id}`, { ...input, id }, config)).data,
  delete: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.delete<MutationResult>(`/courses/${id}`, config)).data,
};
