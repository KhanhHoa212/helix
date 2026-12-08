import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  ClassDetailSummary,
  ClassRecord,
  SharedClassListParams,
} from "../types";

export const classesApi = {
  list: async <TParams extends SharedClassListParams = SharedClassListParams>(
    params: TParams = {} as TParams,
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassRecord>> =>
    (
      await client.get<PagedResponse<ClassRecord>>("/classes", {
        ...config,
        params,
      })
    ).data,

  get: async <TDetail = ClassDetailSummary>(
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<TDetail> =>
    (await client.get<TDetail>(`/classes/${id}`, config)).data,
};
