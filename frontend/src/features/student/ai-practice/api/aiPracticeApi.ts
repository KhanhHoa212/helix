import { ApiError, isAxiosError } from "@/shared/api/apiError";
import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  AiCallState,
  FixItAttemptResult,
  ListeningDictation,
  ListeningDictationAnswer,
  ListeningDictationResult,
  ListeningLesson,
  ListeningQuiz,
  ListeningQuizAnswer,
  ListeningQuizAttemptResult,
  ListeningQuizResultItem,
  ListeningVideo,
  FixItItem,
  AiConversationTurn,
  AiPracticeSession,
  AiSessionSummary,
  AiMistakeWorkout,
  StudentAiContextSummary,
  StudentAiPracticeSessionDetail,
  StudentAiPracticeSessionSummary,
  WorkoutAnswerCheck,
  WorkoutAnswerInput,
  WorkoutMasteryUpdateSummary,
  WorkoutMode,
} from "../types";

interface TurnInput {
  text?: string;
  audioBlob?: Blob;
  fileName?: string;
  /** A suggestion or nudge was on screen when the learner spoke: the turn is not judged for grammar. */
  usedHint?: boolean;
}

/** What a streamed turn knows before its feedback is ready. */
export interface AiTurnReplyPreview {
  transcript: string;
  text: string;
}

type TurnStreamEvent =
  | { type: "reply"; transcript: string; text: string }
  | { type: "turns"; turns: AiConversationTurn[] }
  | { type: "error"; status: number; message: string; code?: string | null };

function buildTurnForm(input: TurnInput): FormData {
  const form = new FormData();
  if (input.text) form.append("Text", input.text);
  if (input.usedHint) form.append("UsedHint", "true");
  if (input.audioBlob) {
    const fileName =
      input.fileName ||
      (input.audioBlob.type.includes("mp4") ? "speech.m4a" : "speech.webm");
    form.append("Audio", input.audioBlob, fileName);
  }
  return form;
}

export interface StartAiPracticeSessionInput {
  scenarioId: string;
  scenarioTitle?: string;
  aiRole?: string;
  openingPrompt?: string;
  suggestedStarters?: string[];
  forceNew?: boolean;
  objectives?: string[];
}

export const aiPracticeApi = {
  getContextSummary: async (
    config: ApiRequestConfig = {},
  ): Promise<StudentAiContextSummary> =>
    (
      await client.get<StudentAiContextSummary>(
        "/student/ai-practice/context",
        config,
      )
    ).data,

  startSession: async (
    input: StartAiPracticeSessionInput,
  ): Promise<AiPracticeSession> =>
    (
      await client.post<AiPracticeSession>(
        "/student/ai-practice/sessions",
        input,
      )
    ).data,

  sendTurn: async (
    sessionId: number,
    input: TurnInput,
  ): Promise<AiConversationTurn[]> =>
    (
      await client.post<AiConversationTurn[]>(
        `/student/ai-practice/sessions/${sessionId}/turns`,
        buildTurnForm(input),
      )
    ).data,

  /**
   * Same as {@link sendTurn}, but the server streams newline-delimited JSON events: `onReply`
   * gets the transcript and the AI reply as soon as Gemini has written them (before the
   * feedback is ready and saved), so the reply can be spoken early. Resolves with the saved turns.
   */
  sendTurnStream: async (
    sessionId: number,
    input: TurnInput,
    onReply?: (preview: AiTurnReplyPreview) => void,
  ): Promise<AiConversationTurn[]> => {
    let linesRead = 0;
    let replied = false;
    const readEvents = (text: string): TurnStreamEvent[] => {
      const lines = text.split("\n");
      const events: TurnStreamEvent[] = [];
      // The last piece is a line still being written (or empty): leave it for the next read.
      for (; linesRead < lines.length - 1; linesRead++) {
        const line = lines[linesRead].trim();
        if (!line) continue;
        try {
          events.push(JSON.parse(line) as TurnStreamEvent);
        } catch {
          // Not an event line: ignore.
        }
      }
      return events;
    };
    const handle = (events: TurnStreamEvent[]) => {
      for (const event of events) {
        if (event.type === "reply" && !replied) {
          replied = true;
          onReply?.({ transcript: event.transcript, text: event.text });
        }
      }
    };

    let body: string;
    try {
      const response = await client.post<string>(
        `/student/ai-practice/sessions/${sessionId}/turns/stream`,
        buildTurnForm(input),
        {
          // XHR exposes the partial body while it downloads (the fetch adapter does not here).
          adapter: "xhr",
          responseType: "text",
          transformResponse: [(data: unknown) => data],
          onDownloadProgress: (progress) => {
            const xhr = (progress.event as ProgressEvent | undefined)
              ?.target as XMLHttpRequest | undefined;
            if (xhr && typeof xhr.responseText === "string") {
              handle(readEvents(xhr.responseText));
            }
          },
        },
      );
      body = typeof response.data === "string" ? response.data : "";
    } catch (error) {
      // An API without the streaming endpoint (older deployment): use the plain one.
      if (
        isAxiosError(error) &&
        (error.response?.status === 404 || error.response?.status === 405) &&
        !error.response.data?.toString().includes('"code"')
      ) {
        return aiPracticeApi.sendTurn(sessionId, input);
      }
      // Errors before the stream started are ordinary JSON error bodies, received as text.
      if (isAxiosError(error) && typeof error.response?.data === "string") {
        try {
          error.response.data = JSON.parse(error.response.data);
        } catch {
          // Leave a non-JSON body as it is.
        }
      }
      throw error;
    }

    linesRead = 0;
    const events = readEvents(`${body}\n`);
    handle(events);

    const failure = events.find((event) => event.type === "error");
    if (failure && failure.type === "error") {
      throw new ApiError({
        message: failure.message,
        status: failure.status,
        code: failure.code ?? "",
      });
    }
    const done = events.find((event) => event.type === "turns");
    if (!done || done.type !== "turns") {
      throw new ApiError({
        message: "The AI reply was interrupted. Please try again.",
        code: "STREAM_INCOMPLETE",
      });
    }
    return done.turns;
  },

  getFixItItems: async (sessionId: number): Promise<FixItItem[]> =>
    (
      await client.get<FixItItem[]>(
        `/student/ai-practice/sessions/${sessionId}/fix-it`,
      )
    ).data,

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
      input.fileName ||
        (input.audioBlob.type.includes("mp4") ? "speech.m4a" : "speech.webm"),
    );
    return (
      await client.post<FixItAttemptResult>(
        "/student/ai-practice/fix-it/attempts",
        form,
      )
    ).data;
  },

  /** The listening library: curated 5-6 minute videos whose transcripts are saved with the app. */
  getListeningVideos: async (): Promise<ListeningVideo[]> =>
    (
      await client.get<ListeningVideo[]>(
        "/student/ai-practice/listening-videos",
      )
    ).data,

  /** Saves a finished quiz; the server grades the choices itself. */
  submitListeningQuizAttempt: async (input: {
    videoId: string;
    /** The quiz's protected answer key (from the quiz): quizzes are not saved, so the server grades with this. */
    quizToken: string;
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

  /**
   * New questions for a video at the student's current level, written by the AI each time the student starts it
   * (two AI calls: write, then review). They are not saved.
   */
  getListeningQuiz: async (
    videoId: string,
    /** The questions of the student's last try at this video, so the AI asks about other things. */
    previousQuestions: string[] = [],
  ): Promise<ListeningQuiz> =>
    (
      await client.post<ListeningQuiz>(
        "/student/ai-practice/listening-quiz",
        { videoId, previousQuestions },
        { timeout: 150_000 },
      )
    ).data,

  /**
   * A dictation of a video: real sentences of it, of a length for the student's level, to hear and type one by one.
   * No AI writes it, so it is ready at once. Each start picks other sentences.
   */
  getListeningDictation: async (videoId: string): Promise<ListeningDictation> =>
    (
      await client.post<ListeningDictation>(
        "/student/ai-practice/listening-dictation",
        { videoId },
      )
    ).data,

  /** Saves a finished dictation; the server grades the typing word by word itself. */
  submitListeningDictation: async (input: {
    videoId: string;
    dictationId: string;
    answers: ListeningDictationAnswer[];
  }): Promise<ListeningDictationResult> =>
    (
      await client.post<ListeningDictationResult>(
        "/student/ai-practice/listening-dictation/attempts",
        input,
      )
    ).data,

  /** The whole video cut into sentences, from its saved transcript. */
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
    /** A topic whose mistakes come first. */
    topic?: string;
  }): Promise<AiMistakeWorkout> =>
    (
      await client.post<AiMistakeWorkout>(
        "/student/ai-practice/workout/mistakes",
        {
          mode: options?.mode ?? "adaptive_mix",
          fromSessionId: options?.fromSessionId,
          topic: options?.topic,
        },
      )
    ).data,

  /** Checks one question of a review set. The first option checked is the one that counts, also in the results. */
  checkWorkoutAnswer: async (
    workoutToken: string,
    questionId: string,
    optionId: string,
  ): Promise<WorkoutAnswerCheck> =>
    (
      await client.post<WorkoutAnswerCheck>(
        "/student/ai-practice/workout/mistakes/check",
        { workoutToken, questionId, optionId },
      )
    ).data,

  /** The chosen options go back with the set's answer key: the server grades them, the browser never says what was right. */
  submitWorkoutResults: async (
    workoutToken: string,
    answers: WorkoutAnswerInput[],
  ): Promise<WorkoutMasteryUpdateSummary> =>
    (
      await client.post<WorkoutMasteryUpdateSummary>(
        "/student/ai-practice/workout/submit-results",
        { workoutToken, answers },
      )
    ).data,

  getSessions: async (params?: {
    pageNumber?: number;
    pageSize?: number;
    status?: string;
    scenarioId?: string;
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
