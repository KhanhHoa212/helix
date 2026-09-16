import client from "@/shared/api/client";
import type {
  AccessUrlResponse,
  ApiRequestConfig,
  PagedResponse,
  UploadProgressEvent,
} from "@/shared/types/api";
import type {
  Material,
  MaterialListParams,
  MaterialUploadInput,
} from "@/features/materials/types";

export const materialsApi = {
  list: async (
    classId: number,
    params: MaterialListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Material>> =>
    (
      await client.get<PagedResponse<Material>>("/materials", {
        ...config,
        params: { classId, ...params },
      })
    ).data,
  upload: async (
    input: MaterialUploadInput,
    onUploadProgress?: (event: UploadProgressEvent) => void,
    config: ApiRequestConfig = {},
  ): Promise<Material> => {
    const form = new FormData();
    form.append("ClassId", String(input.classId));
    form.append("Title", input.title);
    form.append("FileType", input.fileType);
    form.append("SkillAreaId", String(input.skillAreaId));
    form.append("Level", input.level);
    if (input.description) form.append("Description", input.description);
    if (input.file) form.append("File", input.file);
    if (input.externalUrl) form.append("ExternalUrl", input.externalUrl);
    return (
      await client.post<Material>("/materials", form, {
        ...config,
        onUploadProgress,
      })
    ).data;
  },
  access: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AccessUrlResponse> =>
    (await client.get<AccessUrlResponse>(`/materials/${id}/access-url`, config))
      .data,
  delete: async (id: number, config: ApiRequestConfig = {}): Promise<void> => {
    await client.delete(`/materials/${id}`, config);
  },
};
