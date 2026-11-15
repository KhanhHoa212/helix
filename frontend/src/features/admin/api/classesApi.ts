import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type { AdminClassDetail } from "../types";

export const adminClassesApi = {
  get: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AdminClassDetail> =>
    (await client.get<AdminClassDetail>(`/classes/${id}`, config)).data,
};
