export type QuestionFeedbackStatus =
  | "Pending"
  | "Approved"
  | "Rejected"
  | "NeedsReview";

export type FeedbackChangeType =
  | "AiGenerated"
  | "MentorEdited"
  | "Approved"
  | "Rejected"
  | "Regenerated"
  | "NeedsReview";

export interface QuestionExplanationContent {
  /** Natural Vietnamese translation of the sentence/question; choice questions. */
  translation?: string;
  /** The core explanation and grammar analysis part for choice questions. */
  explanation: string;
  incorrectOptionExplanations?: Record<string, string>;
  relatedKnowledge?: string;
  commonMisconceptions?: string;
  scoringGuide?: string;
  keyExpectedPoints?: string[];
  commonStudentErrors?: string[];
  feedbackGuidance?: string;
}

export interface FeedbackItem {
  questionId: string;
  status: QuestionFeedbackStatus;
  source: string;
  activeContentJson: string | null;
  aiModel: string | null;
  generationAttempt: number;
  approvedBy: number | null;
  approvedByName: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  versionCount: number;
  createdAt: string;
  updatedAt: string | null;
}

export interface FeedbackCountSummary {
  total: number;
  approved: number;
  pending: number;
  rejected: number;
  needsReview: number;
}

export interface ExerciseFeedbackSummary {
  assignmentId: number;
  summary: FeedbackCountSummary;
  items: FeedbackItem[];
}

export interface FeedbackVersion {
  versionNumber: number;
  contentJson: string;
  statusSnapshot: string;
  sourceSnapshot: string;
  changedBy: number;
  changedByName: string | null;
  changeType: FeedbackChangeType;
  changeNote: string | null;
  createdAt: string;
}

export interface GenerateFeedbackResult {
  questionsGenerated: number;
  questionsSkipped: number;
  generatedQuestionIds: string[];
  skippedQuestionIds: string[];
  failedQuestionIds: string[];
  failureReasons?: Record<string, string> | null;
}

