import client from "../../../shared/api/client";
export const materialsApi = {
  list: async (classId, params = {}, config = {}) =>
    (
      await client.get("/materials", {
        ...config,
        params: { classId, ...params },
      })
    ).data,
  upload: async (
    {
      classId,
      title,
      description,
      fileType,
      skillAreaId,
      level,
      file,
      externalUrl,
    },
    onUploadProgress,
    config = {},
  ) => {
    const form = new FormData();
    form.append("ClassId", classId);
    form.append("Title", title);
    form.append("FileType", fileType);
    form.append("SkillAreaId", skillAreaId);
    form.append("Level", level);
    if (description) form.append("Description", description);
    if (file) form.append("File", file);
    if (externalUrl) form.append("ExternalUrl", externalUrl);
    return (
      await client.post("/materials", form, { ...config, onUploadProgress })
    ).data;
  },
  access: async (id, config = {}) =>
    (await client.get(`/materials/${id}/access-url`, config)).data,
  delete: async (id, config = {}) => client.delete(`/materials/${id}`, config),
};
