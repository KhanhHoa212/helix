export type DictationGameMode = "ListenAndType" | "MeaningRecall";

export type DictationPlayStyle = "Challenge" | "Chill";

export type DictationBlankStrategy = "QuickFill" | "FullSentence";

export type DictationGradeBand = "Cap1" | "Cap2" | "Cap3";

export interface FocusWord {
  word: string;
  ipa?: string | null;
  meaningVi?: string | null;
}

export interface PracticeStageSummary {
  id: number;
  slug: string;
  title: string;
  description: string;
  category: string;
  cefrLevel: string;
  gradeBand?: DictationGradeBand | string;
  topicTag: string;
  estimatedMinutes: number;
  itemCount: number;
  source: string;
  bestStarsListen: number;
  bestAccuracyListen: number;
  bestStarsMeaning: number;
  bestAccuracyMeaning: number;
  attemptsCount: number;
  lastPlayedAt: string | null;
  todayCoinsEarned?: number;
}

export interface PracticeItem {
  id: number;
  orderIndex: number;
  englishText: string;
  vietnameseMeaning: string;
  ipaTranscription?: string | null;
  grammarNote?: string | null;
  defaultVoiceName: string;
  difficultyRank: number;
  focusWords: FocusWord[];
}

export interface PracticeStageDetail {
  id: number;
  slug: string;
  title: string;
  description: string;
  category: string;
  cefrLevel: string;
  gradeBand?: DictationGradeBand | string;
  topicTag: string;
  estimatedMinutes: number;
  source: string;
  bestStarsListen: number;
  bestAccuracyListen: number;
  bestStarsMeaning: number;
  bestAccuracyMeaning: number;
  items: PracticeItem[];
}

export interface PlayerGameStats {
  totalXp: number;
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  totalStars: number;
  maxPossibleStars: number;
  bestCombo: number;
  stagesCleared: number;
  totalCompletedRuns: number;
  distinctActiveDays: number;
  unlockedBadges: string[];
}

export interface PracticeStagesFeedResponse {
  playerStats: PlayerGameStats;
  stages: {
    items: PracticeStageSummary[];
    pageNumber: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPreviousPage: boolean;
    hasNextPage: boolean;
  };
}

export interface DictationAttemptHistoryItem {
  id: number;
  deckId: number;
  deckTitle: string;
  cefrLevel: string;
  gameMode: DictationGameMode;
  playStyle: DictationPlayStyle;
  blankStrategy: DictationBlankStrategy;
  correctItems: number;
  totalItems: number;
  accuracyPercent: number;
  scoreXp: number;
  maxCombo: number;
  starsEarned: number;
  rankGrade: string;
  durationSeconds: number;
  isCompleted: boolean;
  completedAt: string;
  itemResults?: SubmitDictationItemResult[];
}

export interface SubmitDictationItemInput {
  itemId: number;
  submittedText: string;
  usedHint?: boolean;
  usedSpeedBonus?: boolean;
}

export interface SubmitDictationItemResult {
  itemId: number;
  expectedText: string;
  submittedText: string;
  isCorrect: boolean;
  vietnameseMeaning: string;
  grammarNote?: string | null;
}

export interface SubmitDictationAttemptResult {
  attemptId: number;
  deckId: number;
  gameMode: DictationGameMode;
  playStyle: DictationPlayStyle;
  totalItems: number;
  correctItems: number;
  accuracyPercent: number;
  scoreXp: number;
  baseXp: number;
  comboBonusXp: number;
  clearBonusXp: number;
  speedBonusXp: number;
  maxCombo: number;
  starsEarned: number;
  rankGrade: string;
  isCompleted: boolean;
  isNewBestStars: boolean;
  newlyUnlockedBadges: string[];
  itemResults: SubmitDictationItemResult[];
  updatedStats: PlayerGameStats;
  coinsEarned?: number;
}
