import type {
  CefrLevel,
  CourseLevel,
  QuestionType,
} from "@/features/student/placement/types";

export type PracticeCategory = "roleplay" | "workout" | "skill-drill";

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
}

export interface AiScenarioPreset {
  id: string;
  title: string;
  goalCategory: string;
  targetSkill: string;
  cefrLevel: CefrLevel;
  aiRole: string;
  openingPrompt: string;
  suggestedStarters: string[];
  focusTags?: string[];
}

export interface AiTurnFeedback {
  score: number;
  grammarNote?: string | null;
  pronunciationNote?: string | null;
  correctedSentence?: string | null;
}

export interface AiConversationTurn {
  id: string;
  role: "assistant" | "user";
  content: string;
  createdAt: string;
  audioUrl?: string | null;
  feedback?: AiTurnFeedback | null;
  suggestedReplies?: string[];
  /** Local optimistic turn while the backend is still transcribing/replying. */
  isPending?: boolean;
}

export interface AiPracticeSession {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  cefrLevel: CefrLevel;
  targetSkillName: string;
  turns: AiConversationTurn[];
}

export interface AiWorkoutQuestion {
  id: string;
  skillAreaName: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; content: string }[];
  acceptedAnswers: string[];
  explanation: string;
}
