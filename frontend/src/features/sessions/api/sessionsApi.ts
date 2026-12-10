import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  Session,
  SessionInput,
  SessionListParams,
  SessionOptions,
  SessionScheduleInput,
  TeachingDetailsInput,
} from "@/features/sessions/types";
import type {
  ClassSessionMaterial,
  SessionMaterial,
} from "@/features/materials/types";

export const sessionsApi = {
  list: async (
    params: SessionListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Session>> =>
    (
      await client.get<PagedResponse<Session>>("/sessions", {
        ...config,
        params,
      })
    ).data,
  listAll: async (
    params: Omit<SessionListParams, "pageNumber" | "pageSize"> = {},
    config: ApiRequestConfig = {},
  ): Promise<Session[]> => {
    const firstPage = (
      await client.get<PagedResponse<Session>>("/sessions", {
        ...config,
        params: { ...params, pageNumber: 1, pageSize: 100 },
      })
    ).data;
    const remainingPages = Array.from(
      { length: Math.max(0, firstPage.totalPages - 1) },
      (_, index) => index + 2,
    );
    if (!remainingPages.length) return firstPage.items;
    const responses = await Promise.all(
      remainingPages.map((pageNumber) =>
        client.get<PagedResponse<Session>>("/sessions", {
          ...config,
          params: { ...params, pageNumber, pageSize: 100 },
        }),
      ),
    );
    return [
      ...firstPage.items,
      ...responses.flatMap((response) => response.data.items),
    ];
  },
  get: async (id: number, config: ApiRequestConfig = {}): Promise<Session> =>
    (await client.get<Session>(`/sessions/${id}`, config)).data,
  options: async (config: ApiRequestConfig = {}): Promise<SessionOptions> =>
    (await client.get<SessionOptions>("/sessions/options", config)).data,
  create: async (
    input: SessionInput,
    config: ApiRequestConfig = {},
  ): Promise<Session> =>
    (await client.post<Session>("/sessions", input, config)).data,
  updateSchedule: async (
    id: number,
    input: SessionScheduleInput,
    config: ApiRequestConfig = {},
  ): Promise<Session> =>
    (await client.put<Session>(`/sessions/${id}/schedule`, input, config)).data,
  updateTeachingDetails: async (
    id: number,
    input: TeachingDetailsInput,
    config: ApiRequestConfig = {},
  ): Promise<Session> =>
    (
      await client.put<Session>(
        `/sessions/${id}/teaching-details`,
        input,
        config,
      )
    ).data,
  cancel: async (
    id: number,
    expectedUpdatedAt: string,
    reason: string,
    config: ApiRequestConfig = {},
  ): Promise<Session> =>
    (
      await client.post<Session>(
        `/sessions/${id}/cancel`,
        { expectedUpdatedAt, reason },
        config,
      )
    ).data,
  complete: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Session> =>
    (
      await client.post<Session>(
        `/sessions/${id}/complete`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  materials: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<SessionMaterial[]> =>
    (await client.get<SessionMaterial[]>(`/sessions/${id}/materials`, config))
      .data,
  classMaterials: async (
    classId: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassSessionMaterial[]> =>
    (
      await client.get<ClassSessionMaterial[]>(
        `/classes/${classId}/session-materials`,
        config,
      )
    ).data,
  attachMaterial: async (
    id: number,
    materialId: number,
    displayOrder = 0,
    config: ApiRequestConfig = {},
  ): Promise<SessionMaterial> =>
    (
      await client.post<SessionMaterial>(
        `/sessions/${id}/materials/${materialId}`,
        { displayOrder },
        config,
      )
    ).data,
  detachMaterial: async (
    id: number,
    materialId: number,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(`/sessions/${id}/materials/${materialId}`, config);
  },
  setMaterialPlacement: async (
    id: number,
    materialId: number,
    isPostSession: boolean,
    expectedIsPostSession: boolean,
  ): Promise<void> => {
    await client.patch(`/sessions/${id}/materials/${materialId}/placement`, {
      isPostSession,
      expectedIsPostSession,
    });
  },
};
