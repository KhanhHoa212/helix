import client from "@/shared/api/client";
import type {
  AccessUrlResponse,
  ApiRequestConfig,
  PagedResponse,
  UploadProgressEvent,
} from "@/shared/types/api";
import type {
  CreateSubmissionInput,
  Submission,
  SubmissionListParams,
} from "@/features/submissions/types";

export const submissionsApi = {
  missing: async (
    params: {
      assignmentId: number;
      pageNumber: number;
      pageSize: number;
      search?: string;
    },
    config: ApiRequestConfig = {},
  ) =>
    (
      await client.get<
        PagedResponse<{ studentId: number; studentName: string }>
      >("/submissions/missing", { ...config, params })
    ).data,
  list: async (
    params: SubmissionListParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<Submission>> =>
    (
      await client.get<PagedResponse<Submission>>("/submissions", {
        ...config,
        params,
      })
    ).data,
  get: async (id: number, config: ApiRequestConfig = {}): Promise<Submission> =>
    (await client.get<Submission>(`/submissions/${id}`, config)).data,
  create: async (
    input: CreateSubmissionInput,
    onUploadProgress?: (event: UploadProgressEvent) => void,
    config: ApiRequestConfig = {},
  ): Promise<Submission> => {
    const form = new FormData();
    form.append("AssignmentId", String(input.assignmentId));
    if (input.textResponse) form.append("TextResponse", input.textResponse);
    input.files.forEach((file) => form.append("Files", file));
    return (
      await client.post<Submission>("/submissions", form, {
        ...config,
        headers: {
          ...config.headers,
          "Idempotency-Key": input.idempotencyKey ?? crypto.randomUUID(),
        },
        onUploadProgress,
      })
    ).data;
  },
  withdraw: async (
    id: number,
    expectedUpdatedAt: string,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(`/submissions/${id}`, {
      ...config,
      data: { expectedUpdatedAt },
    });
  },
  fileAccess: async (
    id: number,
    fileId: number,
    config: ApiRequestConfig = {},
  ): Promise<AccessUrlResponse> =>
    (
      await client.get<AccessUrlResponse>(
        `/submissions/${id}/files/${fileId}/access-url`,
        config,
      )
    ).data,
  fileDownload: async (
    id: number,
    fileId: number,
    config: ApiRequestConfig = {},
  ): Promise<AccessUrlResponse> =>
    (
      await client.get<AccessUrlResponse>(
        `/submissions/${id}/files/${fileId}/access-url`,
        {
          ...config,
          params: { ...config.params, download: true },
        },
      )
    ).data,
};
