export type VocabExample = { en: string; vi: string };

export type VocabWord = {
  key: string;
  list: number;
  lesson: number;
  word: string;
  type: string;
  ipa: string;
  vi: string;
  en: string;
  examples: VocabExample[];
  correctCount: number;
  wrongCount: number;
  remembered: boolean;
};

export type VocabRules = {
  studyCoinsPerMinute: number;
  maxStudyMinutesPerLessonPerDay: number;
  coinsPerCorrect: number;
  passPercent: number;
  passBonus: number;
  perfectBonus: number;
  maxTestCoins: number;
};

export type VocabLessonSummary = {
  list: number;
  lesson: number;
  wordCount: number;
  bestCorrect: number;
  questionCount: number;
  stars: number;
  doneToday: boolean;
  testCoinsToday: number;
  studyMinutesToday: number;
  wordsRemembered: number;
};

export type VocabListSummary = {
  list: number;
  previewWords: string[];
  lessons: VocabLessonSummary[];
  stars: number;
  wordsRemembered: number;
  wordCount: number;
};

export type VocabOverview = {
  lists: VocabListSummary[];
  wordsRemembered: number;
  wordsSeen: number;
  totalWords: number;
  coinsToday: number;
  pendingCoins: number;
  hasDolphin: boolean;
  coinBalance: number | null;
  rules: VocabRules;
};

export type VocabLesson = {
  list: number;
  lesson: number;
  words: VocabWord[];
  summary: VocabLessonSummary;
};

export type VocabStudyState = {
  sessionId: string;
  activeSeconds: number;
  rewardedMinutes: number;
  sessionCoins: number;
  minutesLeftToday: number;
  creditedCoins: number;
  pendingCoins: number;
  coinBalance: number | null;
};

export type VocabQuestionKind =
  | "meaning"
  | "word"
  | "cloze"
  | "listen"
  | "spell";

export type VocabQuestion = {
  id: number;
  kind: VocabQuestionKind;
  prompt: string | null;
  hint: string | null;
  sentence: string | null;
  sentenceVi: string | null;
  speak: string | null;
  options: string[];
};

export type VocabTest = {
  attemptId: string;
  list: number;
  lesson: number;
  questions: VocabQuestion[];
  coinsAlreadyToday: number;
  maxCoins: number;
  expiresAt: string;
};

export type VocabAnswerResult = {
  questionId: number;
  correct: boolean;
  correctOption: number | null;
  correctText: string | null;
  word: VocabWord;
  answeredCount: number;
  correctCount: number;
};

export type VocabTestResult = {
  attemptId: string;
  list: number;
  lesson: number;
  correct: number;
  total: number;
  perfect: boolean;
  passed: boolean;
  stars: number;
  earnedCoins: number;
  rawCoins: number;
  coinsAlreadyToday: number;
  tooFast: boolean;
  expired: boolean;
  doneForToday: boolean;
  creditedCoins: number;
  pendingCoins: number;
  coinBalance: number | null;
  review: {
    questionId: number;
    kind: VocabQuestionKind;
    correct: boolean;
    word: VocabWord;
  }[];
};

export type VocabNotebook = {
  words: VocabWord[];
  remembered: number;
  learning: number;
};
