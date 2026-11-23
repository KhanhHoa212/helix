import client from "@/shared/api/client";
import type { ApiRequestConfig, UploadProgressEvent } from "@/shared/types/api";
import type {
  Assignment,
  AssignmentPage,
  AssignmentAttachment,
  AssignmentInput,
  AssignmentListParams,
  AssignmentOptions,
  AssignmentAnalytics,
} from "@/features/assignments/types";

export const assignmentsApi = {
  schedule: async (
    id: number,
    publishAt: string | null,
    expectedUpdatedAt: string,
  ): Promise<Assignment> =>
    (
      await client.put<Assignment>(`/assignments/${id}/schedule`, {
        publishAt,
        expectedUpdatedAt,
      })
    ).data,
  analytics: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AssignmentAnalytics> =>
    (
      await client.get<AssignmentAnalytics>(
        `/assignments/${id}/analytics`,
        config,
      )
    ).data,
  /**
   * Deleting also erases submitted work and grades. Once anyone has submitted, pass the
   * number of students the mentor confirmed; the server refuses a stale count.
   */
  delete: async (
    id: number,
    expectedUpdatedAt: string,
    acknowledgedSubmittedStudents?: number,
  ): Promise<void> => {
    await client.delete(`/assignments/${id}`, {
      data: { expectedUpdatedAt, acknowledgedSubmittedStudents },
    });
  },
  list: async (
    params: AssignmentListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<AssignmentPage> =>
    (
      await client.get<AssignmentPage>("/assignments", {
        ...config,
        params,
      })
    ).data,
  options: async (config: ApiRequestConfig = {}): Promise<AssignmentOptions> =>
    (await client.get<AssignmentOptions>("/assignments/options", config)).data,
  create: async (
    input: AssignmentInput,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (await client.post<Assignment>("/assignments", input, config)).data,
  update: async (
    id: number,
    input: AssignmentInput,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (await client.put<Assignment>(`/assignments/${id}`, input, config)).data,
  open: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.post<Assignment>(
        `/assignments/${id}/publish`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  unpublish: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.post<Assignment>(
        `/assignments/${id}/unpublish`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  close: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.post<Assignment>(
        `/assignments/${id}/close`,
        { expectedUpdatedAt },
        config,
      )
    ).data,
  reopen: async (
    id: number,
    newDeadline: string,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.post<Assignment>(
        `/assignments/${id}/reopen`,
        { newDeadline, expectedUpdatedAt },
        config,
      )
    ).data,
  updateDeadline: async (
    id: number,
    newDeadline: string,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<Assignment> =>
    (
      await client.patch<Assignment>(
        `/assignments/${id}/deadline`,
        { newDeadline, expectedUpdatedAt },
        config,
      )
    ).data,
  attachments: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AssignmentAttachment[]> =>
    (
      await client.get<AssignmentAttachment[]>(
        `/assignments/${id}/attachments`,
        config,
      )
    ).data,
  addAttachment: async (
    id: number,
    file: File,
    onUploadProgress?: (event: UploadProgressEvent) => void,
    config: ApiRequestConfig = {},
  ): Promise<AssignmentAttachment> => {
    const form = new FormData();
    form.append("file", file);
    return (
      await client.post<AssignmentAttachment>(
        `/assignments/${id}/attachments`,
        form,
        { ...config, onUploadProgress },
      )
    ).data;
  },
  deleteAttachment: async (
    id: number,
    attachmentId: number,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(
      `/assignments/${id}/attachments/${attachmentId}`,
      config,
    );
  },
  attachmentAccess: async (
    id: number,
    attachmentId: number,
    config: ApiRequestConfig = {},
  ): Promise<string> =>
    (
      await client.get<string>(
        `/assignments/${id}/attachments/${attachmentId}/access-url`,
        config,
      )
    ).data,
  attachmentDownload: async (
    id: number,
    attachmentId: number,
    config: ApiRequestConfig = {},
  ): Promise<string> =>
    (
      await client.get<string>(
        `/assignments/${id}/attachments/${attachmentId}/access-url`,
        {
          ...config,
          params: { ...config.params, download: true },
        },
      )
    ).data,
};
