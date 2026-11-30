import client from "@/shared/api/client";
import type { PagedResponse } from "@/shared/types/api";
import type {
  SelfStudyAnswerResult,
  SelfStudyHistoryItem,
  SelfStudyOverview,
  SelfStudyReportReason,
  SelfStudySession,
  StartSelfStudyInput,
} from "../types";

const base = "/student/self-study";

export const selfStudyApi = {
  getOverview: async (): Promise<SelfStudyOverview> =>
    (await client.get<SelfStudyOverview>(`${base}/recommendations`)).data,

  /** Starts a session, or returns the open one of that skill. */
  start: async (input: StartSelfStudyInput): Promise<SelfStudySession> =>
    (await client.post<SelfStudySession>(`${base}/sessions`, input)).data,

  getSession: async (sessionId: number): Promise<SelfStudySession> =>
    (await client.get<SelfStudySession>(`${base}/sessions/${sessionId}`)).data,

  answer: async (
    sessionId: number,
    itemId: number,
    selectedKeys: string[],
  ): Promise<SelfStudyAnswerResult> =>
    (
      await client.post<SelfStudyAnswerResult>(
        `${base}/sessions/${sessionId}/items/${itemId}/answer`,
        { selectedKeys },
      )
    ).data,

  /** Ends a session early: checked answers count, and with none it is simply left. */
  complete: async (sessionId: number): Promise<SelfStudySession> =>
    (
      await client.post<SelfStudySession>(
        `${base}/sessions/${sessionId}/complete`,
      )
    ).data,

  getHistory: async (
    pageNumber: number,
    pageSize: number,
  ): Promise<PagedResponse<SelfStudyHistoryItem>> =>
    (
      await client.get<PagedResponse<SelfStudyHistoryItem>>(
        `${base}/sessions`,
        {
          params: { pageNumber, pageSize },
        },
      )
    ).data,

  report: async (
    itemId: number,
    reason: SelfStudyReportReason,
    note: string,
  ): Promise<void> => {
    await client.post(`${base}/items/${itemId}/report`, {
      reason,
      note: note.trim() || null,
    });
  },
};
