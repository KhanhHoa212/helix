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
  /** Every question is review, so nothing counts: nothing new was left at the level. The session is short. */
  reviewOnly?: boolean;
}

export type SelfStudyNotice =
  | "NewQuestionsPreparing"
  | "NewQuestionsLimit"
  | "FewNewQuestions";

/**
 * Where a skill's practice level stands. It is judged on the latest `window` answers that count at the level, whatever the
 * session sizes: `neededCorrect` of them right, from at least `minSessions` sessions, move it up.
 */
export interface SelfStudyLevelProgress {
  level: string;
  /** Null when self-study goes no higher for this skill for now. */
  nextLevel: string | null;
  answered: number;
  correct: number;
  window: number;
  neededCorrect: number;
  sessions: number;
  minSessions: number;
  /** 1 when these answers just moved practice up, -1 down, 0 otherwise. */
  moved: number;
  /** The skill's measured placement level when known, or null when unmeasured. */
  measuredLevel?: string | null;
  /** True when practice is capped by the +2 placement reach below C2. */
  cappedByPlacement?: boolean;
  /** True when capped by placement AND the student has mastered the ceiling level. */
  readyForPlacementRetake?: boolean;
}

type LevelProgressKey =
  | "selfStudy:result.levelMovedUp"
  | "selfStudy:result.levelMovedDown"
  | "selfStudy:result.levelTop"
  | "selfStudy:result.levelAtCeiling"
  | "selfStudy:result.levelReadyForRetake"
  | "selfStudy:result.levelCollecting"
  | "selfStudy:result.levelNeedCorrect"
  | "selfStudy:result.levelNeedSession";

/** The sentence that says where the level stands and what is left to do. */
export function levelProgressText(
  progress: SelfStudyLevelProgress,
  t: (key: LevelProgressKey, options?: Record<string, unknown>) => string,
): string {
  const values = {
    level: progress.level,
    next: progress.nextLevel ?? "",
    measured: progress.measuredLevel ?? progress.level,
    answered: progress.answered,
    correct: progress.correct,
    window: progress.window,
    needed: progress.neededCorrect,
    remaining: Math.max(0, progress.window - progress.answered),
  };
  if (progress.moved > 0) return t("selfStudy:result.levelMovedUp", values);
  if (progress.moved < 0) return t("selfStudy:result.levelMovedDown", values);
  if (!progress.nextLevel) {
    if (progress.readyForPlacementRetake)
      return t("selfStudy:result.levelReadyForRetake", values);
    if (progress.cappedByPlacement)
      return t("selfStudy:result.levelAtCeiling", values);
    return t("selfStudy:result.levelTop", values);
  }
  if (progress.answered < progress.window)
    return t("selfStudy:result.levelCollecting", values);
  if (progress.correct < progress.neededCorrect)
    return t("selfStudy:result.levelNeedCorrect", values);
  return t("selfStudy:result.levelNeedSession", values);
}

/** What an ended session amounted to. */
export interface SelfStudyOutcome {
  /** Enough new questions at the session's level (approved, or AI that passed the checks) to count toward the practice level. */
  counted: boolean;
  /** Enough of them were approved questions for the session to count toward the profile's score as well. */
  profileCounted?: boolean;
  scoredCount: number;
  scoredCorrect: number;
  /** Missing when the server did not work it out (for example right after the last answer, until the session is read again). */
  level?: SelfStudyLevelProgress | null;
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
  | "PracticeCeilingReached"
  | "WeakestSkill"
  | "LowestLevel"
  | "SkillIdle"
  | "PlacementRecheck"
  | "PlacementStale"
  | "FirstSteps"
  | "KeepSharp"
  | "RecurringMistake";

/** Where a review of a topic opens: the speaking-mistake review, or a self-study set of the topic. */
export type ReviewTarget = "mistake-review" | "self-study";

/** For a review: the topic and the numbers behind it. */
export interface RecommendationTopic {
  code: string;
  nameEn: string;
  nameVi: string;
  /** Times it was said wrong in calls of the last 30 days. */
  speakingTimes: number;
  /** Answers on it in quizzes, the placement test and the mistake reviews. */
  answered: number;
  wrong: number;
  lastAt?: string | null;
  opens: ReviewTarget;
}

export interface SelfStudyRecommendation {
  kind: "Placement" | "Practice" | "Warmup" | "Review";
  reason: SelfStudyRecommendationReason;
  /** Set for practice, which only offers the self-study skills. */
  skill?: SelfStudySkill | null;
  /** A knowledge point to put first; for a review, the topic's code. */
  detailTag?: string | null;
  minutes: number;
  target: "placement" | ReviewTarget;
  topic?: RecommendationTopic | null;
}

export interface SelfStudySkillState {
  skill: SelfStudySkill;
  /** Enough approved questions, or a session of it is still open. */
  available: boolean;
  practiceLevel: string;
  openSessionId?: number | null;
  measuredLevel?: string | null;
  levelProgress?: SelfStudyLevelProgress | null;
}

export interface SelfStudyOverview {
  items: SelfStudyRecommendation[];
  selfStudyAvailable: boolean;
  /** False until the server can keep sessions. */
  sessionsReady: boolean;
  skills: SelfStudySkillState[];
  openMistakeCount: number;
  generatedAt: string;
  retakeAvailableAt?: string | null;
  aiEnabled?: boolean;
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

/** The minutes a day a student can aim for; each step of the plan is about five of them. */
export const DAILY_GOALS = [5, 10, 15] as const;
export type DailyGoalMinutes = (typeof DAILY_GOALS)[number];

/** A daily plan step can target a written self-study skill, AI Speaking, or Listening video. */
export type DailyPlanSkill = SelfStudySkill | "Speaking" | "Listening";

export const isSelfStudySkill = (skill: string): skill is SelfStudySkill =>
  skill === "Grammar" || skill === "Vocabulary" || skill === "Reading";

export interface DailyPlanStep {
  kind: "Practice" | "Warmup" | "Review";
  skill: DailyPlanSkill;
  /** A knowledge point to put first; for a review, the topic's code. */
  detailTag?: string | null;
  reason: SelfStudyRecommendationReason;
  minutes: number;
  done: boolean;
  /** For a review: where it opens, and the topic's name. */
  target?: ReviewTarget | null;
  topicNameEn?: string | null;
  topicNameVi?: string | null;
}

/** Today's plan (Vietnam day), fixed when it was first read. `ready` is false while the server cannot keep one. */
export interface DailyPlan {
  ready: boolean;
  /** The Vietnam calendar day, YYYY-MM-DD. */
  planDate: string;
  goalMinutes: number;
  steps: DailyPlanStep[];
  doneCount: number;
  completed: boolean;
  /** The first step not done, or null when all are (or there are none). */
  nextStepIndex: number | null;
  /**
   * The skills really finished today (a completed speaking call, a listening quiz, a self-study set), whether or not the plan has a
   * step for them. Missing from an older server.
   */
  practicedToday?: string[] | null;
}

/** A new question from another level (filling a session whose level ran out): practice, not scored. */
export const isOffLevel = (item: SelfStudyItem) =>
  !item.isReview && !item.scored;
