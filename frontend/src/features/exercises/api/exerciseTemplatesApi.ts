import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  ExerciseTemplate,
  ExerciseTemplateDetail,
  ExerciseTemplateListParams,
  ExerciseTemplatePage,
  CreateTemplateInput,
  UpdateTemplateInput,
  AssignTemplateInput,
} from "@/features/exercises/types/template";
import type { Assignment } from "@/features/assignments/types";

export const exerciseTemplatesApi = {
  list: async (
    params: ExerciseTemplateListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplatePage> =>
    (
      await client.get<ExerciseTemplatePage>("/exercise-templates", {
        ...config,
        params,
      })
    ).data,

  get: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplateDetail> =>
    (
      await client.get<ExerciseTemplateDetail>(
        `/exercise-templates/${id}`,
        config,
      )
    ).data,

  create: async (
    input: CreateTemplateInput,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplate> =>
    (await client.post<ExerciseTemplate>("/exercise-templates", input, config))
      .data,

  import: async (
    title: string,
    skillAreaId: number,
    file: File,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplate> => {
    const form = new FormData();
    form.append("title", title);
    form.append("skillAreaId", String(skillAreaId));
    form.append("file", file);
    return (
      await client.post<ExerciseTemplate>("/exercise-templates/import", form, {
        ...config,
        headers: { "Content-Type": "multipart/form-data" },
      })
    ).data;
  },

  update: async (
    id: number,
    input: UpdateTemplateInput,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplate> =>
    (
      await client.put<ExerciseTemplate>(
        `/exercise-templates/${id}`,
        input,
        config,
      )
    ).data,

  delete: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(`/exercise-templates/${id}`, {
      ...config,
      data: { expectedUpdatedAt },
    });
  },

  retry: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplate> =>
    (
      await client.post<ExerciseTemplate>(
        `/exercise-templates/${id}/retry`,
        {},
        config,
      )
    ).data,

  fromAssignment: async (
    assignmentId: number,
    title?: string,
    config: ApiRequestConfig = {},
  ): Promise<ExerciseTemplate> =>
    (
      await client.post<ExerciseTemplate>(
        `/exercise-templates/from-assignment/${assignmentId}`,
        { title },
        config,
      )
    ).data,

  assign: async (
    id: number,
    input: AssignTemplateInput,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.post<Assignment>(
        `/exercise-templates/${id}/assign`,
        input,
        config,
      )
    ).data,
};
