import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiSessionSummary,
  AiWorkoutQuestion,
  StudentAiContextSummary,
  StudentAiPracticeSessionDetail,
  StudentAiPracticeSessionSummary,
  WorkoutAnswerResultItem,
  WorkoutMasteryUpdateSummary,
  WorkoutMode,
} from "../types";

export interface StartAiPracticeSessionInput {
  scenarioId: string;
  scenarioTitle?: string;
  aiRole?: string;
  cefrLevel?: string;
  targetSkillName?: string;
  openingPrompt?: string;
  suggestedStarters?: string[];
  customTopic?: string;
  forceNew?: boolean;
}

export const aiPracticeApi = {
  getContextSummary: async (
    config: ApiRequestConfig = {},
  ): Promise<StudentAiContextSummary> =>
    (await client.get<StudentAiContextSummary>("/student/ai-practice/context", config))
      .data,

  startSession: async (
    input: StartAiPracticeSessionInput,
  ): Promise<AiPracticeSession> =>
    (await client.post<AiPracticeSession>("/student/ai-practice/sessions", input))
      .data,

  sendTurn: async (
    sessionId: number,
    input: {
      text?: string;
      audioBlob?: Blob;
      fileName?: string;
      retryOfTurnId?: number;
    },
  ): Promise<AiConversationTurn[]> => {
    const form = new FormData();
    if (input.text) form.append("Text", input.text);
    if (input.retryOfTurnId) {
      form.append("RetryOfTurnId", String(input.retryOfTurnId));
    }
    if (input.audioBlob) {
      const fileName =
        input.fileName ||
        (input.audioBlob.type.includes("mp4") ? "speech.m4a" : "speech.webm");
      form.append("Audio", input.audioBlob, fileName);
    }
    return (
      await client.post<AiConversationTurn[]>(
        `/student/ai-practice/sessions/${sessionId}/turns`,
        form,
      )
    ).data;
  },

  generateSkillWorkout: async (
    skillAreaId?: number,
  ): Promise<AiWorkoutQuestion[]> =>
    (
      await client.post<AiWorkoutQuestion[]>("/student/ai-practice/workout", {
        skillAreaId,
      })
    ).data,

  completeSession: async (sessionId: number): Promise<AiSessionSummary> =>
    (
      await client.post<AiSessionSummary>(
        `/student/ai-practice/sessions/${sessionId}/complete`,
      )
    ).data,

  generateMistakeWorkout: async (options?: {
    mode?: WorkoutMode;
    fromSessionId?: number;
  }): Promise<AiWorkoutQuestion[]> =>
    (
      await client.post<AiWorkoutQuestion[]>(
        "/student/ai-practice/workout/mistakes",
        {
          mode: options?.mode ?? "adaptive_mix",
          fromSessionId: options?.fromSessionId,
        },
      )
    ).data,

  submitWorkoutResults: async (
    results: WorkoutAnswerResultItem[],
  ): Promise<WorkoutMasteryUpdateSummary> =>
    (
      await client.post<WorkoutMasteryUpdateSummary>(
        "/student/ai-practice/workout/submit-results",
        { results },
      )
    ).data,

  getSessions: async (params?: {
    pageNumber?: number;
    pageSize?: number;
    status?: string;
  }): Promise<PagedResponse<StudentAiPracticeSessionSummary>> =>
    (
      await client.get<PagedResponse<StudentAiPracticeSessionSummary>>(
        "/student/ai-practice/sessions",
        { params },
      )
    ).data,

  getSessionDetail: async (
    sessionId: number,
  ): Promise<StudentAiPracticeSessionDetail> =>
    (
      await client.get<StudentAiPracticeSessionDetail>(
        `/student/ai-practice/sessions/${sessionId}`,
      )
    ).data,
};