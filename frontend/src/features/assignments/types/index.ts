import type { PaginationParams, PagedResponse } from "@/shared/types/api";

export interface AssignmentPage extends PagedResponse<Assignment> {
  counts?: {
    all: number;
    pending: number;
    submitted: number;
    graded: number;
  } | null;
}

export type AssignmentStatus = "Draft" | "Published" | "PastDue" | "Closed";

export interface Assignment {
  id: number;
  classId: number;
  className: string;
  title: string;
  instructions?: string | null;
  skillAreaId: number;
  skillAreaName: string;
  deadline: string;
  maxScore: number;
  status: AssignmentStatus;
  isPastDue: boolean;
  allowLateSubmission: boolean;
  latePenaltyPercent: number;
  allowResubmission: boolean;
  maxResubmissionCount: number;
  maxSubmissionFiles: number;
  showScoreImmediately?: boolean;
  showFeedbackImmediately?: boolean;
  createdAt: string;
  updatedAt: string;
  sessionId?: number | null;
  sessionTitle?: string | null;
  currentSubmission?: AssignmentSubmission | null;
  hasInteractiveExercise?: boolean;
  submissionCount?: number;
  pendingGradingCount?: number;
  scheduledPublishAt?: string | null;
  scheduleFailure?: string | null;
}

export interface AssignmentAnalytics {
  assignmentId: number;
  participants: number;
  submitted: number;
  missing: number;
  pendingGrading: number;
  gradedNotReturned: number;
  returned: number;
  scored: number;
  averageScore: number | null;
  lowestScore: number | null;
  highestScore: number | null;
  maxScore: number;
  distribution: Array<{
    fromPercent: number;
    toPercent: number;
    count: number;
  }>;
}

export interface AssignmentSubmission {
  id: number;
  attemptNumber: number;
  status: "NotSubmitted" | "Submitted" | "Late" | "Graded" | "Returned";
  submittedAt?: string | null;
  textResponse?: string | null;
  files: Array<{
    id: number;
    fileName: string;
    fileSize?: number | null;
  }>;
  updatedAt: string;
  currentGrade?: {
    id: number;
    score: number;
    feedback: string;
    changeReason?: string | null;
    gradedAt: string;
  } | null;
}

export interface AssignmentListParams extends PaginationParams {
  search?: string;
  submissionState?: "all" | "pending" | "submitted" | "graded";
  assignmentId?: number;
  classId?: number;
  status?: AssignmentStatus | "";
  sessionId?: number;
  unassignedOnly?: boolean;
}

export interface AssignmentOption {
  id: number;
  name: string;
}

export interface AssignmentOptions {
  classes: AssignmentOption[];
  skillAreas: AssignmentOption[];
}

export interface AssignmentAttachment {
  id: number;
  assignmentId: number;
  fileName: string;
  createdAt: string;
}

export interface AssignmentInput {
  classId: number;
  title: string;
  instructions?: string | null;
  skillAreaId: number;
  deadline: string;
  maxScore: number;
  allowLateSubmission: boolean;
  latePenaltyPercent: number;
  allowResubmission: boolean;
  maxResubmissionCount: number;
  maxSubmissionFiles: number;
  expectedUpdatedAt?: string;
  sessionId?: number | null;
  clearSession?: boolean;
  showScoreImmediately?: boolean;
  showFeedbackImmediately?: boolean;
}
