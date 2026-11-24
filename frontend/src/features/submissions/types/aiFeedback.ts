export type AiFeedbackGenerationStatus =
  | "Pending"
  | "Processing"
  | "Generated"
  | "Failed";

/** Mentor review gate: students only see AI essay feedback a mentor approved. */
export type AiFeedbackReviewStatus = "Pending" | "Approved";

export interface StudentQuestionFeedback {
  explanation: string;
  selectedOptionExplanation?: string | null;
  commonMisconceptions?: string | null;
  relatedKnowledge?: string | null;
  /** Vietnamese translation of the sentence/question; choice questions. */
  translation?: string | null;
}

export interface SubmissionExerciseQuestionReview {
  questionId: string;
  kind: string;
  prompt: string;
  points: number;
  earnedPoints: number | null;
  isCorrect: boolean | null;
  studentAnswer?: string | null;
  status: "Evaluated" | "PendingMentor";
  feedback: StudentQuestionFeedback | null;
}

export interface SubmissionExerciseReview {
  submissionId: number;
  assignmentId: number;
  attemptNumber: number;
  earnedPoints: number | null;
  possiblePoints: number;
  submittedAt?: string | null;
  requiresManualGrading: boolean;
  questions: SubmissionExerciseQuestionReview[];
  scoreVisible?: boolean;
  feedbackVisible?: boolean;
  officialScore?: number | null;
  submissionStatus?: string | null;
  mentorFeedback?: string | null;
}

export interface EssayError {
  /** Exact substring copied from the student's answer. */
  original: string;
  correction: string;
  explanation: string;
  /** Optional 0-based non-overlapping character span inside the raw student answer. */
  startIndex?: number | null;
  endIndex?: number | null;
}

export interface EssayCriteria {
  content: string;
  grammar: string;
  vocabulary: string;
  organization: string;
}

export interface EssayQuestionResult {
  questionId: string;
  /** AI points; null in mentor-released copies (students never get AI scores). */
  suggestedPoints?: number | null;
  maxPoints: number;
  evaluationSummary: string;
  grammarIssues: string[];
  vocabularyNotes: string[];
  strengths: string[];
  improvements: string[];
  contentAnalysis?: string | null;
  errors?: EssayError[] | null;
  criteria?: EssayCriteria | null;
}

export interface SubmissionAiFeedback {
  submissionId: number;
  generationStatus: AiFeedbackGenerationStatus;
  suggestedScore: number | null;
  overallFeedback: string | null;
  perQuestionJson: string | null;
  aiModel: string | null;
  failureReason: string | null;
  generatedAt: string | null;
  isAiProvisional: boolean;
  mentorGrade?: number | null;
  reviewStatus: AiFeedbackReviewStatus;
  reviewedAt?: string | null;
  /** Mentor/Admin only. */
  reviewedByName?: string | null;
  /** Mentor/Admin only: the content released to the student. */
  releasedOverallFeedback?: string | null;
  /** Mentor/Admin only: the per-question content released to the student. */
  releasedPerQuestionJson?: string | null;
  /** Mentor/Admin only: optimistic-concurrency version for approval. */
  updatedAt?: string | null;
  /** Mentor/Admin only: language the AI feedback was written in; null for legacy rows. */
  language?: "vi" | "en" | null;
}

export interface ReleasedEssayQuestionFeedback {
  questionId: string;
  evaluationSummary: string;
  strengths: string[];
  improvements: string[];
  grammarIssues: string[];
  vocabularyNotes: string[];
  contentAnalysis?: string | null;
}

export interface ApproveSubmissionAiFeedbackRequest {
  overallFeedback: string | null;
  questions: ReleasedEssayQuestionFeedback[];
  expectedUpdatedAt: string;
  /** false when the same save already notifies the student (grade return/update). Default true. */
  notifyStudent?: boolean;
}

export interface SubmissionAiFeedbackReviewResult {
  submissionId: number;
  reviewStatus: AiFeedbackReviewStatus;
  reviewedAt: string;
  updatedAt: string;
}
