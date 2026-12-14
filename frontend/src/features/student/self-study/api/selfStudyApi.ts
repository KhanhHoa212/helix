import client from "@/shared/api/client";
import type { PagedResponse } from "@/shared/types/api";
import type {
  DailyPlan,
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

  /** Today's plan: the first read of a day saves it. Not ready until the server has the plan table. */
  getDailyPlan: async (): Promise<DailyPlan> =>
    (await client.get<DailyPlan>(`${base}/daily-plan`)).data,

  /** Chooses 5, 10 or 15 minutes a day; the reply is today's plan with that goal. */
  setDailyGoal: async (minutes: number): Promise<DailyPlan> =>
    (await client.put<DailyPlan>(`${base}/daily-goal`, { minutes })).data,

  /**
   * Starts a new session. An open one of that skill is ended first (counted when it has answers, dropped when it has
   * none), unless it was made a moment ago and is untouched: then it is returned, so a double tap makes one session.
   */
  start: async (input: StartSelfStudyInput): Promise<SelfStudySession> =>
    (await client.post<SelfStudySession>(`${base}/sessions`, input)).data,

  /**
   * Ends the sessions the student left open and nobody has touched for hours: one with an answer counts as ended early, one
   * without is dropped and its questions are new again. A set left a moment ago stays open for "Continue". Called once when
   * the Learning Hub opens; it also gets new AI questions ready.
   */
  leaveOpen: async (): Promise<number> =>
    (
      await client.post<{ closed: number }>(
        `${base}/sessions/leave-open`,
        null,
        { params: { keepRecent: true } },
      )
    ).data.closed,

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
