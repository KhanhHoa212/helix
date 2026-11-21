import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import type {
  DictationAttemptHistoryItem,
  DictationBlankStrategy,
  DictationGameMode,
  DictationPlayStyle,
  FocusWord,
  PracticeStageDetail,
  PracticeStagesFeedResponse,
  SubmitDictationItemInput,
  SubmitDictationAttemptResult,
} from "../types";

export interface GetPracticeStagesParams {
  cefrLevel?: string;
  category?: string;
  source?: string;
  search?: string;
  pageNumber?: number;
  pageSize?: number;
}

export interface GenerateAiPracticeQuestInput {
  topic: string;
  cefrLevel: string;
  category: string;
  sentenceCount: number;
}

export interface CreateCustomDeckItemInput {
  englishText: string;
  vietnameseMeaning?: string;
  focusWords?: FocusWord[];
}

export interface CreateCustomPracticeDeckInput {
  title: string;
  cefrLevel: string;
  items: CreateCustomDeckItemInput[];
}

export interface SubmitDictationAttemptPayload {
  deckId: number;
  gameMode: DictationGameMode;
  playStyle: DictationPlayStyle;
  blankStrategy: DictationBlankStrategy;
  durationSeconds: number;
  hintsUsedCount: number;
  heartsRemaining: number;
  isCompleted: boolean;
  items: SubmitDictationItemInput[];
}

export const dictationPracticeApi = {
  getStages: async (
    params: GetPracticeStagesParams = {},
    config: ApiRequestConfig = {},
  ): Promise<PracticeStagesFeedResponse> => {
    const response = await client.get<PracticeStagesFeedResponse>(
      "/student/dictation-practice/stages",
      {
        ...config,
        params,
      },
    );
    return response.data;
  },

  getStageDetail: async (
    deckId: number,
    config: ApiRequestConfig = {},
  ): Promise<PracticeStageDetail> => {
    const response = await client.get<PracticeStageDetail>(
      `/student/dictation-practice/stages/${deckId}`,
      config,
    );
    return response.data;
  },

  getHistory: async (
    params: {
      pageNumber?: number;
      pageSize?: number;
      gameMode?: DictationGameMode;
    } = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<DictationAttemptHistoryItem>> => {
    const response = await client.get<
      PagedResponse<DictationAttemptHistoryItem>
    >("/student/dictation-practice/history", {
      ...config,
      params,
    });
    return response.data;
  },

  generateAiQuest: async (
    input: GenerateAiPracticeQuestInput,
  ): Promise<PracticeStageDetail> => {
    const response = await client.post<PracticeStageDetail>(
      "/student/dictation-practice/generate-quest",
      input,
    );
    return response.data;
  },

  createCustomDeck: async (
    input: CreateCustomPracticeDeckInput,
  ): Promise<PracticeStageDetail> => {
    const response = await client.post<PracticeStageDetail>(
      "/student/dictation-practice/custom-decks",
      input,
    );
    return response.data;
  },

  submitAttempt: async (
    payload: SubmitDictationAttemptPayload,
  ): Promise<SubmitDictationAttemptResult> => {
    const response = await client.post<SubmitDictationAttemptResult>(
      "/student/dictation-practice/attempts",
      payload,
    );
    return response.data;
  },

  warmupVoices: (
    items: Array<{ text: string; voice?: string; rate?: string }>,
  ): void => {
    if (items.length === 0 || typeof window === "undefined") return;
    void fetch("/ai-voice/api/v1/tts/warmup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: items.slice(0, 10).map((item) => ({
          text: item.text,
          voice: item.voice ?? "en-US-JennyNeural",
          rate: item.rate ?? "+0%",
          pitch: "+0Hz",
        })),
      }),
    }).catch(() => undefined);
  },
};
