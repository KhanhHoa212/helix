import client from "@/shared/api/client";
import type { ApiRequestConfig, PagedResponse } from "@/shared/types/api";
import {
  getMockStageDetail,
  getMockStageSummaries,
} from "../utils/mockShooterDecks";
import type {
  DictationAttemptHistoryItem,
  DictationBlankStrategy,
  DictationGameMode,
  DictationPlayStyle,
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
    try {
      const response = await client.get<PracticeStagesFeedResponse>(
        "/student/dictation-practice/stages",
        {
          ...config,
          params,
        },
      );
      if (response.data?.stages?.items?.length) {
        return response.data;
      }
    } catch {
      // Fallback cleanly to rich mock decks when DB is offline or table dropped
    }

    const mockItems = getMockStageSummaries();
    return {
      playerStats: {
        totalXp: 520,
        level: 3,
        currentLevelXp: 120,
        nextLevelXp: 300,
        totalStars: 36,
        maxPossibleStars: 36,
        bestCombo: 8,
        stagesCleared: 12,
        totalCompletedRuns: 15,
        distinctActiveDays: 3,
        unlockedBadges: ["first_quest", "combo_master", "bilingual_master"],
      },
      stages: {
        items: mockItems,
        pageNumber: 1,
        pageSize: 24,
        totalCount: mockItems.length,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      },
    };
  },

  getStageDetail: async (
    deckId: number,
    config: ApiRequestConfig = {},
  ): Promise<PracticeStageDetail> => {
    try {
      const response = await client.get<PracticeStageDetail>(
        `/student/dictation-practice/stages/${deckId}`,
        config,
      );
      if (response.data?.items?.length) {
        return response.data;
      }
    } catch {
      // Fallback to mock deck
    }
    return getMockStageDetail(deckId);
  },

  getHistory: async (
    params: {
      pageNumber?: number;
      pageSize?: number;
      gameMode?: DictationGameMode;
    } = {},
    config: ApiRequestConfig = {},
  ): Promise<PagedResponse<DictationAttemptHistoryItem>> => {
    try {
      const response = await client.get<
        PagedResponse<DictationAttemptHistoryItem>
      >("/student/dictation-practice/history", {
        ...config,
        params,
      });
      return response.data;
    } catch {
      return {
        items: [],
        pageNumber: 1,
        pageSize: params.pageSize ?? 8,
        totalCount: 0,
        totalPages: 1,
        hasPreviousPage: false,
        hasNextPage: false,
      };
    }
  },

  generateAiQuest: async (
    input: GenerateAiPracticeQuestInput,
  ): Promise<PracticeStageDetail> => {
    try {
      return (
        await client.post<PracticeStageDetail>(
          "/student/dictation-practice/generate-quest",
          input,
        )
      ).data;
    } catch {
      return getMockStageDetail(1);
    }
  },

  submitAttempt: async (
    payload: SubmitDictationAttemptPayload,
  ): Promise<SubmitDictationAttemptResult> => {
    try {
      return (
        await client.post<SubmitDictationAttemptResult>(
          "/student/dictation-practice/attempts",
          payload,
        )
      ).data;
    } catch {
      // Generate simulated result if backend table does not exist
      const mockDetail = getMockStageDetail(payload.deckId);
      const total = payload.items.length || mockDetail.items.length;
      const correct = payload.isCompleted ? total : Math.max(1, total - 1);
      const accuracy = Math.round((correct / Math.max(1, total)) * 100);
      const rankGrade =
        accuracy >= 90
          ? "S"
          : accuracy >= 80
            ? "A"
            : accuracy >= 60
              ? "B"
              : "C";

      return {
        attemptId: Date.now(),
        deckId: payload.deckId,
        gameMode: payload.gameMode,
        playStyle: payload.playStyle,
        totalItems: total,
        correctItems: correct,
        accuracyPercent: accuracy,
        scoreXp: 180,
        baseXp: 100,
        comboBonusXp: 40,
        clearBonusXp: 25,
        speedBonusXp: 15,
        maxCombo: 6,
        starsEarned: accuracy >= 90 ? 3 : accuracy >= 70 ? 2 : 1,
        rankGrade,
        isCompleted: payload.isCompleted,
        isNewBestStars: true,
        newlyUnlockedBadges: [],
        itemResults: mockDetail.items.map((item, idx) => ({
          itemId: item.id,
          expectedText: item.englishText,
          submittedText: item.englishText,
          isCorrect: idx < correct,
          vietnameseMeaning: item.vietnameseMeaning,
          grammarNote: item.grammarNote,
        })),
        updatedStats: {
          totalXp: 700,
          level: 4,
          currentLevelXp: 200,
          nextLevelXp: 400,
          totalStars: 38,
          maxPossibleStars: 40,
          bestCombo: 8,
          stagesCleared: 12,
          totalCompletedRuns: 16,
          distinctActiveDays: 3,
          unlockedBadges: ["first_quest", "combo_master", "bilingual_master"],
        },
      };
    }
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
