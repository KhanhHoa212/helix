export type AiFeedbackGenerationStatus = "Pending" | "Processing" | "Generated" | "Failed";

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
}

export interface EssayQuestionResult {
  questionId: string;
  suggestedPoints: number;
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
}

