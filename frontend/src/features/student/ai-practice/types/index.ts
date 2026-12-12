import type {
  CefrLevel,
  CourseLevel,
  QuestionType,
} from "@/features/assessments/types/proficiency";

export * from "./listening";

export type PracticeCategory = "roleplay" | "dictation-game" | "listening";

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
  /**
   * Evidence from the placement test. This is the only measured level; effectiveCefrLevel is the
   * working setting the AI tailors to and may still be its untouched default, so never show that
   * one as if it were the student's result.
   */
  placementEvidence?: PlacementEvidenceSummary | null;
  /** The placement level across the student's tests (not only the newest), by the same rule as the Coordinator overview. */
  placementLevel?: string | null;
  /** True while a lower newest result waits for a second one before the level comes down. */
  placementLevelHolding?: boolean;
  /**
   * What is known about each skill, read from the student's skill state. Null or absent means the student has no such
   * state yet, so every level is unknown (not a failure).
   */
  skillLevels?: StudentSkillLevel[] | null;
  /** The estimated level the student's next speaking call is held at (A1 until they have moved up). Read from the learning ledger. */
  speakingLevel?: CefrLevel;
}

/** One skill of the student: the level measured for it (null when none) and how much to trust it. Mirrors StudentSkillLevelDto. */
export interface StudentSkillLevel {
  skill: string;
  /** The confirmed question level (PreA1 to C2) a Final measurement supports. Null when the skill was never measured. */
  level: string | null;
  /** A lower level the newest measurement showed, which waits for a second one before it replaces `level`. */
  heldLevel: string | null;
  status: "NoData" | "Emerging" | "Developing" | "Solid";
  score: number | null;
  confidence: number;
  source: string | null;
  measuredAt: string | null;
}

export interface PlacementEvidenceSummary {
  attemptId: number;
  completedAt: string;
  estimationStatus: string;
  estimatedCefr: string | null;
  skills: Array<{
    skillCode: "Grammar" | "Vocabulary" | "Reading" | "Listening";
    count: number;
    supportedQuestionLevel: string | null;
  }>;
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
  titleVi?: string;
  descriptionVi?: string;
  goalCategory: string;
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
  /** Mission goals: A1 3, A2/B1 4, B2 5. The call ends naturally once they are all done. */
  objectives?: string[];
}

export interface StudentAiPracticeSessionSummary {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  aiRole: string;
  cefrLevel: CefrLevel;
  status: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  turnsCount: number;
  createdAt: string;
  completedAt?: string | null;
  /** Turn budget and goal counts; 0 for calls made before missions existed. */
  maxUserTurns?: number;
  goalsDone?: number;
  goalsTotal?: number;
}

export interface StudentAiPracticeSessionDetail {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  aiRole: string;
  cefrLevel: CefrLevel;
  status: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  createdAt: string;
  completedAt?: string | null;
  turns: AiConversationTurn[];
  summary?: AiSessionSummary | null;
}

export interface AiPhonePronunciation {
  phone: string;
  score: number;
  status: "good" | "warning" | "bad";
}

export interface AiWordPronunciation {
  word: string;
  score: number;
  status: "good" | "warning" | "bad";
  issue?: string | null;
  targetIpa?: string | null;
  /** Per-phoneme acoustic scores from pronunciation-service (GOP). */
  phones?: AiPhonePronunciation[] | null;
}

/** Acoustic scores measured by pronunciation-service, not estimated by the LLM. */
export interface AiPronunciationScores {
  overallScore: number;
  fluencyScore: number;
  completenessScore: number;
  speechRateSps: number;
  durationSeconds: number;
  referenceText: string;
  source: "gop";
  /** "uncertain": the recording does not fit its transcript, so these scores are shown but not counted. Anything else counts. */
  reliability?: "unverified" | "reliable" | "uncertain";
}

export interface AiTurnFeedback {
  score: number;
  grammarNote?: string | null;
  correctedSentence?: string | null;
  words?: AiWordPronunciation[] | null;
  detectedLanguage?: "en" | "vi" | "mixed" | null;
  pronunciationScores?: AiPronunciationScores | null;
}

export interface AiConversationTurn {
  id: string;
  role: "assistant" | "user";
  content: string;
  createdAt: string;
  audioUrl?: string | null;
  feedback?: AiTurnFeedback | null;
  suggestedReplies?: string[];
  /** Sent with each AI reply: goals and turn budget after this turn. */
  callState?: AiCallState | null;
  /** Guided (beginner) mode: Vietnamese meaning of an AI line and of its suggested replies. */
  contentVi?: string | null;
  suggestedRepliesVi?: string[] | null;
  /** Local optimistic turn while the backend is still transcribing/replying. */
  isPending?: boolean;
  /** Local AI reply shown (and spoken) from the stream before the saved turn arrives. */
  isProvisional?: boolean;
  /** Id of the provisional turn this saved turn replaces: it was already spoken. */
  streamedFrom?: string;
}

export interface AiPracticeSession {
  id: number;
  scenarioId: string;
  scenarioTitle: string;
  cefrLevel: CefrLevel;
  status?: "Active" | "Completed" | "Abandoned";
  overallScore?: number | null;
  completedAt?: string | null;
  turns: AiConversationTurn[];
  callState?: AiCallState | null;
}

/** One item of the "Fix it" drill, built by the server (shown text = scored text). */
export interface FixItItem {
  mistakeId: string;
  kind: "sentence" | "sound";
  /** What they said in the call (sentence items). */
  original?: string | null;
  target: string;
  /** The sound to practise, e.g. "θ" (sound items). */
  phone?: string | null;
  /** Vietnamese tip: why (sentence) or how to make the sound. */
  tipVi?: string | null;
  /** Minimal pairs to hear the difference (sound items). */
  pairs: { target: string; contrast: string }[];
}

export interface FixItAttemptResult {
  mistakeId: string;
  targetText: string;
  attemptNumber: number;
  passed: boolean;
  /** Passed, or the last allowed attempt: move on to the next item. */
  isFinal: boolean;
  words: AiWordPronunciation[];
  scores: AiPronunciationScores;
  masteryStatus: "New" | "Reviewing" | "Mastered";
  /** The recording fits the learner's old (wrong) sentence clearly better than the corrected one. */
  saidOriginal?: boolean;
}

export interface AiObjective {
  text: string;
  completed: boolean;
  /** Learner turn from which the AI brings this goal up (goals are spread over the call). */
  unlockTurn?: number;
}

export interface AiCallState {
  objectives: AiObjective[];
  userTurnCount: number;
  /** 0 = no limit (older sessions). */
  maxUserTurns: number;
  isExtended: boolean;
  canExtend: boolean;
  /** Every goal done or the turn limit reached: the AI has said goodbye. */
  hasEnded: boolean;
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

/**
 * Report scores are computed by the server from measured data (older reports: Gemini's guess).
 * A part is null when the call gave nothing to measure it on.
 */
export interface AiSessionSummary {
  sessionId: number;
  isAbandoned: boolean;
  overallScore: number;
  /** Measured speech fluency (GOP). */
  fluencyScore: number | null;
  /** Share of English sentences that needed no correction. */
  accuracyScore: number | null;
  /** Share of the call's goals reached. */
  goalsScore?: number | null;
  /** True for reports scored from measured data; false for older reports Gemini scored. */
  scoresMeasured?: boolean;
  encouragingFeedback: string;
  newMistakes: AiRecordedMistakeItem[];
  allUnmasteredMistakes: AiRecordedMistakeItem[];
  /** Measured (GOP) pronunciation over the whole session; absent if no turn was scored. */
  pronunciation?: AiSessionPronunciation | null;
  objectives?: AiObjective[] | null;
  /** Where this call left the student's speaking level. Absent on reports from before levels were tracked. */
  levelProgress?: SpeakingLevelProgress | null;
}

/** Mirrors SpeakingLevelProgressDto: moving up takes 3 valid calls at the level averaging 75+, none under 60. */
export interface SpeakingLevelProgress {
  level: CefrLevel;
  promoted: boolean;
  validSessions: number;
  averageScore: number | null;
}

export interface AiWeakSound {
  phone: string;
  averageScore: number;
  weakCount: number;
  exampleWords: string[];
}

export interface AiSessionPronunciation {
  averageScore: number;
  averageFluency: number;
  scoredTurns: number;
  weakSounds: AiWeakSound[];
}

/** The option the student chose for one question of a mistake-review set. The server decides whether it was right. */
export interface WorkoutAnswerInput {
  questionId: string;
  optionId: string | null;
}

/** A mistake-review set and its protected answer key, which goes back with each check and with the answers. */
export interface AiMistakeWorkout {
  /** The questions without their answers: the server checks each one. */
  questions: AiReviewQuestion[];
  /** Null when the set is empty. */
  workoutToken: string | null;
  /** The topic whose mistakes come first, when one was asked for and the set has some of them. */
  topic?: ReviewTopic | null;
}

export interface ReviewTopic {
  code: string;
  nameEn: string;
  nameVi: string;
}

/** A question of a mistake-review set as the browser gets it: no accepted answer and no explanation. */
export interface AiReviewQuestion {
  id: string;
  skillAreaName: string;
  type: QuestionType;
  prompt: string;
  options: { id: string; content: string }[];
  mistakeId?: string | null;
  grammarRuleTag?: string | null;
  sourceSessionCreatedAt?: string | null;
}

/** The server's check of one review question. The first option checked is the one that counts. */
export interface WorkoutAnswerCheck {
  questionId: string;
  chosenOptionId: string;
  isCorrect: boolean;
  acceptedAnswers: string[];
  explanation?: string | null;
}

export interface WorkoutMasteryUpdateSummary {
  totalSubmitted: number;
  masteredCount: number;
  reviewingCount: number;
  newlyMasteredTags: string[];
}

export type WorkoutMode = "adaptive_mix" | "direct_errors" | "similar_patterns";
