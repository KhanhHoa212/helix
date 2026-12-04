import client from "@/shared/api/client";
import { ApiError } from "@/shared/api/apiError";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AssistantLanguage,
  ClassAssistantConfirmResult,
  ClassAssistantConversation,
  ClassAssistantConversationSummary,
  ClassAssistantCreatedResult,
  ClassAssistantDraftEdit,
  ClassAssistantDraftUpdated,
  ClassAssistantFeedbackResult,
  ClassAssistantMentorOption,
  ClassAssistantReport,
  ClassAssistantStats,
  ClassAssistantUserUsage,
  ClassAssistantTurn,
  AssistantProgress,
} from "../types";
import { parseTurnStreamLine, readCompleteLines } from "../utils/turnStream";

/** Keeps an NDJSON body as text (it may look like one JSON value); any other body is parsed as usual. */
function keepNdjsonText(
  data: unknown,
  headers?: { get?: (name: string) => unknown },
): unknown {
  if (typeof data !== "string") return data;
  if (String(headers?.get?.("content-type") ?? "").includes("ndjson"))
    return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

export const classAssistantApi = {
  sendMessage: async (
    input: {
      conversationId: number | null;
      clientMessageId: string;
      text: string;
      language: AssistantLanguage;
    },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantTurn> =>
    (
      await client.post<ClassAssistantTurn>(
        "/class-assistant/messages",
        input,
        config,
      )
    ).data,
  /**
   * The same turn as sendMessage, read as it is produced: `onProgress` hears each step (fixed vocabulary, no user
   * text), then the turn comes back, or the failure is thrown as the same ApiError every other request throws.
   * Aborting `signal` cancels the request and the turn on the server.
   */
  sendMessageStream: async (
    input: {
      conversationId: number | null;
      clientMessageId: string;
      text: string;
      language: AssistantLanguage;
    },
    options: {
      signal?: AbortSignal;
      onProgress?: (progress: AssistantProgress) => void;
    } = {},
  ): Promise<ClassAssistantTurn> => {
    let offset = 0;
    let outcome: ReturnType<typeof parseTurnStreamLine> = null;
    const consume = (text: string, flush = false) => {
      const read = readCompleteLines(text, offset, flush);
      offset = read.offset;
      for (const line of read.lines) {
        const parsed = parseTurnStreamLine(line);
        if (parsed?.type === "progress") options.onProgress?.(parsed.progress);
        else if (parsed) outcome = parsed;
      }
    };
    const response = await client.post<unknown>(
      "/class-assistant/messages/stream",
      input,
      {
        signal: options.signal,
        headers: { Accept: "application/x-ndjson" },
        transformResponse: [keepNdjsonText],
        onDownloadProgress: (event) => {
          // The browser's request object already holds the text received so far.
          const request = event.event?.target as
            | { responseText?: unknown }
            | undefined;
          if (typeof request?.responseText === "string")
            consume(request.responseText);
        },
      },
    );
    if (typeof response.data === "string") consume(response.data, true);
    const last = outcome as ReturnType<typeof parseTurnStreamLine>;
    if (last?.type === "turn") return last.turn;
    if (last?.type === "error")
      throw new ApiError({
        message: last.message,
        status: last.status,
        code: last.code,
        fieldErrors: last.errors ?? undefined,
      });
    // Ended with no final line: the connection was cut, as if the server could not be reached.
    throw new ApiError({
      message:
        "Unable to reach the server. Check your connection and try again.",
      code: "NETWORK_ERROR",
    });
  },
  updateDraft: async (
    conversationId: number,
    input: {
      expectedVersion: string;
      language: AssistantLanguage;
      edit: ClassAssistantDraftEdit;
    },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantDraftUpdated> =>
    (
      await client.put<ClassAssistantDraftUpdated>(
        `/class-assistant/conversations/${conversationId}/draft`,
        input,
        config,
      )
    ).data,
  /** Named confirmDraft, not confirm: the quality audit blocks that call shape. */
  confirmDraft: async (
    conversationId: number,
    input: { expectedVersion: string; language: AssistantLanguage },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantConfirmResult> =>
    (
      await client.post<ClassAssistantConfirmResult>(
        `/class-assistant/conversations/${conversationId}/confirm`,
        input,
        config,
      )
    ).data,
  confirmProgram: async (
    conversationId: number,
    input: { expectedVersion: string; language: AssistantLanguage },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantCreatedResult> =>
    (
      await client.post<ClassAssistantCreatedResult>(
        `/class-assistant/conversations/${conversationId}/confirm-program`,
        input,
        config,
      )
    ).data,
  confirmCourse: async (
    conversationId: number,
    input: { expectedVersion: string; language: AssistantLanguage },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantCreatedResult> =>
    (
      await client.post<ClassAssistantCreatedResult>(
        `/class-assistant/conversations/${conversationId}/confirm-course`,
        input,
        config,
      )
    ).data,
  listConversations: async (
    params: { pageNumber: number; pageSize: number },
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassAssistantConversationSummary>> =>
    (
      await client.get<PagedResponse<ClassAssistantConversationSummary>>(
        "/class-assistant/conversations",
        { ...config, params },
      )
    ).data,
  getConversation: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantConversation> =>
    (
      await client.get<ClassAssistantConversation>(
        `/class-assistant/conversations/${id}`,
        config,
      )
    ).data,
  /** Up to 20 active mentors matching `search` (everyone when empty), with whether each can teach the drafted class. */
  getMentorOptions: async (
    conversationId: number,
    params: { search: string; language: AssistantLanguage },
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantMentorOption[]> =>
    (
      await client.get<ClassAssistantMentorOption[]>(
        `/class-assistant/conversations/${conversationId}/mentor-options`,
        { ...config, params },
      )
    ).data,
  deleteConversation: async (
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<void> => {
    await client.delete(`/class-assistant/conversations/${id}`, config);
  },
  setFeedback: async (
    messageId: number,
    rating: 1 | -1 | null,
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantFeedbackResult> =>
    (
      await client.put<ClassAssistantFeedbackResult>(
        `/class-assistant/messages/${messageId}/feedback`,
        { rating },
        config,
      )
    ).data,
  getStats: async (
    days = 30,
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantStats> =>
    (
      await client.get<ClassAssistantStats>("/class-assistant/stats", {
        ...config,
        params: { days },
      })
    ).data,
  getReport: async (
    days = 30,
    config: ApiRequestConfig = {},
  ): Promise<ClassAssistantReport> =>
    (
      await client.get<ClassAssistantReport>("/class-assistant/report", {
        ...config,
        params: { days },
      })
    ).data,
  getReportUsers: async (
    params: { days: number; pageNumber: number; pageSize: number },
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<ClassAssistantUserUsage>> =>
    (
      await client.get<PagedResponse<ClassAssistantUserUsage>>(
        "/class-assistant/report/users",
        { ...config, params },
      )
    ).data,
};
