import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AiCallState,
  FixItAttemptResult,
  ListeningLesson,
  ListeningQuiz,
  ListeningQuizAnswer,
  ListeningQuizAttemptResult,
  ListeningQuizResultItem,
  ListeningReportReason,
  FixItItem,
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
  forceNew?: boolean;
  objectives?: string[];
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
    },
  ): Promise<AiConversationTurn[]> => {
    const form = new FormData();
    if (input.text) form.append("Text", input.text);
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

  getFixItItems: async (sessionId: number): Promise<FixItItem[]> =>
    (await client.get<FixItItem[]>(`/student/ai-practice/sessions/${sessionId}/fix-it`)).data,

  submitFixItAttempt: async (input: {
    mistakeId: string;
    attemptNumber: number;
    audioBlob: Blob;
    fileName?: string;
  }): Promise<FixItAttemptResult> => {
    const form = new FormData();
    form.append("MistakeId", input.mistakeId);
    form.append("AttemptNumber", String(input.attemptNumber));
    form.append(
      "Audio",
      input.audioBlob,
      input.fileName || (input.audioBlob.type.includes("mp4") ? "speech.m4a" : "speech.webm"),
    );
    return (await client.post<FixItAttemptResult>("/student/ai-practice/fix-it/attempts", form)).data;
  },

  /** AI comprehension questions for a video (written once per video, then saved). */
  /** Saves a finished quiz; the server grades the choices itself. */
  submitListeningQuizAttempt: async (input: {
    videoId: string;
    answers: ListeningQuizAnswer[];
  }): Promise<ListeningQuizAttemptResult> =>
    (
      await client.post<ListeningQuizAttemptResult>(
        "/student/ai-practice/listening-quiz/attempts",
        input,
      )
    ).data,

  getListeningQuizResults: async (): Promise<ListeningQuizResultItem[]> =>
    (
      await client.get<ListeningQuizResultItem[]>(
        "/student/ai-practice/listening-quiz/results",
      )
    ).data,

  /** Takes a video the student opened but never finished off their recent list. */
  forgetListeningVideo: async (videoId: string): Promise<void> => {
    await client.delete(
      `/student/ai-practice/listening-quiz/opened/${encodeURIComponent(videoId)}`,
    );
  },

  /** Tells us a question has a problem; enough reports hide it for everyone. */
  reportListeningQuestion: async (input: {
    videoId: string;
    questionId: string;
    reason: ListeningReportReason;
  }): Promise<{ hidden: boolean }> =>
    (
      await client.post<{ hidden: boolean }>(
        "/student/ai-practice/listening-quiz/reports",
        input,
      )
    ).data,

  getListeningQuiz: async (videoId: string): Promise<ListeningQuiz> =>
    (
      await client.get<ListeningQuiz>("/student/ai-practice/listening-quiz", {
        params: { videoId },
        // The first quiz for a video waits for the AI.
        timeout: 90_000,
      })
    ).data,

  /** The whole video cut into sentences, from its English captions. */
  getVideoTranscript: async (videoId: string): Promise<ListeningLesson> => {
    const { data } = await client.get<Omit<ListeningLesson, "id">>(
      "/student/ai-practice/video-transcript",
      { params: { videoId } },
    );
    return { ...data, id: `yt-${videoId}` };
  },

  extendSession: async (sessionId: number): Promise<AiCallState> =>
    (
      await client.post<AiCallState>(
        `/student/ai-practice/sessions/${sessionId}/extend`,
      )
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