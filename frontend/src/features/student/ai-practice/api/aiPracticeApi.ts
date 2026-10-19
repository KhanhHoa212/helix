import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  AiConversationTurn,
  AiPracticeSession,
  AiWorkoutQuestion,
  StudentAiContextSummary,
} from "../types";

export interface StartAiPracticeSessionInput {
  scenarioId: string;
  scenarioTitle: string;
  aiRole?: string;
  cefrLevel?: string;
  targetSkillName?: string;
  openingPrompt?: string;
  suggestedStarters?: string[];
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
    input: { text?: string; audioBlob?: Blob },
  ): Promise<AiConversationTurn[]> => {
    const form = new FormData();
    if (input.text) form.append("Text", input.text);
    if (input.audioBlob) form.append("Audio", input.audioBlob, "speech.webm");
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
};