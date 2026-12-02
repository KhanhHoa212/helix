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
  /**
   * An answer here counts toward the practice level: a question met for the first time at the session's level, approved or AI.
   * False for review and for the easier questions that fill a session when its level runs out.
   */
  scored: boolean;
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
  /** Only on the reply that created the session: why it includes earlier or easier questions. */
  notice?: SelfStudyNotice | null;
  /** With a notice: how many new questions at the level the session has. */
  newQuestionCount?: number | null;
  /** Only for an ended session. */
  outcome?: SelfStudyOutcome | null;
}

export type SelfStudyNotice =
  | "NewQuestionsPreparing"
  | "NewQuestionsLimit"
  | "FewNewQuestions";

/** What an ended session amounted to. */
export interface SelfStudyOutcome {
  /** Enough new questions at the session's level (approved, or AI that passed the checks) to count toward the practice level. */
  counted: boolean;
  /** Enough of them were approved questions for the session to count toward the profile's score as well. */
  profileCounted?: boolean;
  scoredCount: number;
  scoredCorrect: number;
  /** Missing when the server did not work it out (for example right after the last answer, until the session is read again). */
  level?: {
    level: string;
    /** Null when self-study goes no higher for this skill for now. */
    nextLevel: string | null;
    sessionsToNext: number;
    upRatio: number;
  } | null;
  labels: { label: string; correct: number; answered: number }[];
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
  /** Grammar and Vocabulary: 5, 10, 15 or 20. */
  questionCount?: number;
  /** Practise again the mistakes of this finished session. */
  retryOfSessionId?: number;
}

/** A new question from another level (filling a session whose level ran out): practice, not scored. */
export const isOffLevel = (item: SelfStudyItem) =>
  !item.isReview && !item.scored;
