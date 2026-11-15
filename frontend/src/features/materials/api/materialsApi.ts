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
  MaterialFolder,
  MaterialLibraryParams,
} from "@/features/materials/types";

export const materialsApi = {
  update: async (
    id: number,
    input: MaterialUploadInput & {
      expectedUpdatedAt: string;
      replaceSource: boolean;
    },
  ): Promise<void> => {
    const form = new FormData();
    form.append("Title", input.title);
    form.append("Description", input.description ?? "");
    form.append("SkillAreaId", String(input.skillAreaId));
    form.append("Level", input.level);
    form.append("ExpectedUpdatedAt", input.expectedUpdatedAt);
    form.append("ReplaceSource", String(input.replaceSource));
    form.append("FileType", input.fileType);
    if (input.replaceSource && input.file) form.append("File", input.file);
    if (input.replaceSource && input.externalUrl)
      form.append("ExternalUrl", input.externalUrl);
    await client.put(`/materials/${id}`, form);
  },
  archive: async (
    id: number,
    archived: boolean,
    expectedUpdatedAt: string,
  ): Promise<void> => {
    await client.patch(`/materials/${id}/archive`, {
      archived,
      expectedUpdatedAt,
    });
  },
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
    if (input.classId != null) form.append("ClassId", String(input.classId));
    if (input.shared !== undefined) form.append("Shared", String(input.shared));
    if (input.folderId != null) form.append("FolderId", String(input.folderId));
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
  download: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AccessUrlResponse> =>
    (
      await client.get<AccessUrlResponse>(`/materials/${id}/access-url`, {
        ...config,
        params: { download: true },
      })
    ).data,
  library: async (
    params: MaterialLibraryParams,
    config: ApiRequestConfig = {},
  ) =>
    (
      await client.get<{
        breadcrumbs: MaterialFolder[];
        folders: PagedResponse<MaterialFolder>;
        files: PagedResponse<Material>;
      }>("/materiallibrary", { ...config, params })
    ).data,
  saveFolder: async (input: {
    name: string;
    shared: boolean;
    parentId: number | null;
    id?: number;
  }) =>
    (await client.post<{ id: number }>("/materiallibrary/folders", input)).data,
  deleteFolder: async (id: number, shared: boolean): Promise<void> => {
    await client.delete(`/materiallibrary/folders/${id}`, {
      params: { shared },
    });
  },
  detachClass: async (classId: number, materialId: number): Promise<void> => {
    await client.delete(
      `/materiallibrary/classes/${classId}/materials/${materialId}`,
    );
  },
  attachLibrary: async (input: {
    classId: number;
    sessionId: number | null;
    shared: boolean;
    materialIds: number[];
    folderIds: number[];
  }) =>
    (await client.post<{ added: number }>("/materiallibrary/attach", input))
      .data,
};
