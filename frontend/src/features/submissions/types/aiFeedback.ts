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
}

export interface SubmissionAiFeedbackReviewResult {
  submissionId: number;
  reviewStatus: AiFeedbackReviewStatus;
  reviewedAt: string;
  updatedAt: string;
}
