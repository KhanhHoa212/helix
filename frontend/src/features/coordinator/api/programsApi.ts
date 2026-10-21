import client from "@/shared/api/client";
import type {
  ApiRequestConfig,
  MutationResult,
  PagedResponse,
} from "@/shared/types/api";
import type {
  DuplicateProgramInput,
  DuplicateProgramResult,
  Program,
  ProgramDetail,
  ProgramInput,
  ProgramListParams,
} from "@/features/coordinator/types";

export const programsApi = {
  list: async (
    params: ProgramListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Program>> =>
    (
      await client.get<PagedResponse<Program>>("/programs", {
        ...config,
        params,
      })
    ).data,
  get: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ProgramDetail> =>
    (await client.get<ProgramDetail>(`/programs/${id}`, config)).data,
  create: async (
    input: ProgramInput,
    config: ApiRequestConfig = {},
  ): Promise<Program> =>
    (await client.post<Program>("/programs", input, config)).data,
  duplicate: async (
    id: number,
    input: DuplicateProgramInput,
    config: ApiRequestConfig = {},
  ): Promise<DuplicateProgramResult> =>
    (
      await client.post<DuplicateProgramResult>(
        `/programs/${id}/duplicate`,
        input,
        config,
      )
    ).data,
  update: async (
    id: number,
    input: ProgramInput,
    config: ApiRequestConfig = {},
  ): Promise<Program> =>
    (await client.put<Program>(`/programs/${id}`, { ...input, id }, config))
      .data,
  archive: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.post<MutationResult>(`/programs/${id}/archive`, {}, config))
      .data,
  restore: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.post<MutationResult>(`/programs/${id}/restore`, {}, config))
      .data,
  deletePermanently: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<MutationResult> =>
    (await client.delete<MutationResult>(`/programs/${id}`, config)).data,
};
