/** Mirrors the self-study DTOs of the API (enums arrive as their names). */

export type SelfStudySkill = "Grammar" | "Vocabulary" | "Reading";

export type SelfStudyStatus = "InProgress" | "Completed" | "Abandoned";

export type SelfStudyReportReason =
  | "WrongAnswer"
  | "Ambiguous"
  | "BadExplanation"
  | "Typo"
  | "Other";

/** Sent only once a question is answered. */
export interface SelfStudyAnswer {
  selectedKeys: string[];
  isCorrect: boolean;
  correctKeys: string[];
  explanation: {
    rationale: string;
    evidenceQuote?: string | null;
    commonMistakeNote?: string | null;
  };
  answeredAt: string;
}

export interface SelfStudyItem {
  id: number;
  position: number;
  prompt: string;
  instructions: string;
  type: "SingleChoice" | "MultipleChoice";
  level?: string | null;
  /** "AiDraft" is an AI question nobody has reviewed yet. */
  source: "Approved" | "AiDraft";
  /** The student has seen it before: practice that does not count toward the profile. */
  isReview: boolean;
  /** The knowledge point, sent only once the question is answered. */
  label?: string | null;
  options: { key: string; content: string }[];
  answer?: SelfStudyAnswer | null;
  reported: boolean;
}

export interface SelfStudySession {
  id: number;
  skill: SelfStudySkill;
  practiceLevel: string;
  status: SelfStudyStatus;
  reason: string;
  focusLabel?: string | null;
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  createdAt: string;
  endedAt?: string | null;
  passage?: { title: string; text: string } | null;
  items: SelfStudyItem[];
}

export interface SelfStudyAnswerResult {
  item: SelfStudyItem;
  status: SelfStudyStatus;
  answeredCount: number;
  correctCount: number;
  endedAt?: string | null;
}

export interface SelfStudyHistoryItem {
  id: number;
  skill: SelfStudySkill;
  practiceLevel: string;
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  endedAt: string;
}

export type SelfStudyRecommendationReason =
  | "PlacementInProgress"
  | "PlacementNeeded"
  | "WeakestSkill"
  | "LowestLevel"
  | "SkillIdle"
  | "PlacementRecheck"
  | "PlacementStale"
  | "FirstSteps"
  | "KeepSharp";

export interface SelfStudyRecommendation {
  kind: "Placement" | "Practice" | "Warmup";
  reason: SelfStudyRecommendationReason;
  /** Set for practice, which only offers the self-study skills. */
  skill?: SelfStudySkill | null;
  detailTag?: string | null;
  minutes: number;
  target: "placement" | "self-study";
}

export interface SelfStudySkillState {
  skill: SelfStudySkill;
  /** Enough approved questions, or a session of it is still open. */
  available: boolean;
  practiceLevel: string;
  openSessionId?: number | null;
}

export interface SelfStudyOverview {
  items: SelfStudyRecommendation[];
  selfStudyAvailable: boolean;
  /** False until the server can keep sessions. */
  sessionsReady: boolean;
  skills: SelfStudySkillState[];
  openMistakeCount: number;
  generatedAt: string;
}

export interface StartSelfStudyInput {
  skill?: string | null;
  detailLabel?: string | null;
  reason?: string | null;
}
