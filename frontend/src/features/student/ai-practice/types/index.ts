import type {
  CefrLevel,
  CourseLevel,
  QuestionType,
} from "@/features/student/placement/types";

export * from "./listening";

export type PracticeCategory =
  | "roleplay"
  | "workout"
  | "skill-drill"
  | "listening";

export type SkillFocus = "grammar-vocabulary" | "listening-reading";

export interface StudentAiContextSummary {
  effectiveCefrLevel: CefrLevel;
  effectiveCourseLevel: CourseLevel;
  learningGoals: string[];
  deviceAvailability: string[];
  strongestSkill?: { id?: number; name: string; percent: number } | null;
  weakestSkill?: { id?: number; name: string; percent: number } | null;
  activeWeaknesses: string[];
  lastMentorFeedback?: string | null;
  streakDays?: number;
  weeklyActiveDays?: number[];
}

export type AiTopicCategory =
  | "All"
  | "Daily Life"
  | "Travel"
  | "Workplace"
  | "Academic"
  | "Social";

export interface AiScenarioPreset {
  id: string;
  title: string;
  goalCategory: string;
  targetSkill: string;
  cefrLevel: CefrLevel;
  aiRole: string;
  characterName?: string;
  avatarUrl?: string;
  voiceName?: string;
  openingPrompt: string;
  suggestedStarters: string[];
  focusTags?: string[];
  category?: "Daily Life" | "Travel" | "Workplace" | "Academic" | "Social";
  estimatedMinutes?: number;
  description?: string;
}

export interface StudentAiPracticeSessionSummary {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  aiRole: string;
  cefrLevel: CefrLevel;
  targetSkillName: string;
  status: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  turnsCount: number;
  createdAt: string;
  completedAt?: string | null;
}

export interface StudentAiPracticeSessionDetail {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  aiRole: string;
  cefrLevel: CefrLevel;
  targetSkillName: string;
  status: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  createdAt: string;
  completedAt?: string | null;
  turns: AiConversationTurn[];
  summary?: AiSessionSummary | null;
}

export interface AiWordPronunciation {
  word: string;
  score: number;
  status: "good" | "warning" | "bad";
  issue?: string | null;
  targetIpa?: string | null;
  actualIpa?: string | null;
}

export interface AiTurnFeedback {
  score: number;
  grammarNote?: string | null;
  pronunciationNote?: string | null;
  correctedSentence?: string | null;
  words?: AiWordPronunciation[] | null;
  vietnameseMistakeClinic?: string | null;
  retryComparisonNote?: string | null;
  detectedLanguage?: "en" | "vi" | "mixed" | null;
}

export interface AiConversationTurn {
  id: string;
  role: "assistant" | "user";
  content: string;
  createdAt: string;
  audioUrl?: string | null;
  feedback?: AiTurnFeedback | null;
  suggestedReplies?: string[];
  retryOfTurnId?: number | null;
  /** Local optimistic turn while the backend is still transcribing/replying. */
  isPending?: boolean;
}

export interface AiPracticeSession {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  cefrLevel: CefrLevel;
  targetSkillName: string;
  status?: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  completedAt?: string | null;
  turns: AiConversationTurn[];
}

export interface AiRecordedMistakeItem {
  id: string;
  sessionId: number;
  mistakeType: string;
  originalExcerpt: string;
  correctedExcerpt: string;
  explanation: string;
  grammarRuleTag: string;
  masteryStatus: "New" | "Reviewing" | "Mastered";
  practiceCount: number;
  correctCount: number;
  consecutiveCorrectCount: number;
  createdAt: string;
  lastPracticedAt?: string | null;
}

export interface AiSessionSummary {
  sessionId: number;
  isAbandoned: boolean;
  overallScore: number;
  fluencyScore: number;
  accuracyScore: number;
  encouragingFeedback: string;
  newMistakes: AiRecordedMistakeItem[];
  allUnmasteredMistakes: AiRecordedMistakeItem[];
}

export interface WorkoutAnswerResultItem {
  mistakeId: string;
  isCorrect: boolean;
}

export interface WorkoutMasteryUpdateSummary {
  totalSubmitted: number;
  masteredCount: number;
  reviewingCount: number;
  newlyMasteredTags: string[];
}

export type WorkoutMode = "adaptive_mix" | "direct_errors" | "similar_patterns";

export interface AiWorkoutQuestion {
  id: string;
  skillAreaName: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; content: string }[];
  acceptedAnswers: string[];
  explanation: string;
  mistakeId?: string | null;
  grammarRuleTag?: string | null;
  sourceSessionCreatedAt?: string | null;
}
