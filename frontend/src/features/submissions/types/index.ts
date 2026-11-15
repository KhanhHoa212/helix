import type { PaginationParams } from "@/shared/types/api";

export type SubmissionStatus =
  | "NotSubmitted"
  | "Submitted"
  | "Late"
  | "Graded"
  | "Returned";

export interface SubmissionFile {
  id: number;
  fileName: string;
  fileSize?: number | null;
}

export interface SubmissionGrade {
  id: number;
  score: number;
  feedback: string;
  changeReason?: string | null;
  gradedAt: string;
}

export interface Submission {
  id: number;
  assignmentId: number;
  assignmentTitle: string;
  studentId: number;
  studentName: string;
  attemptNumber: number;
  textResponse?: string | null;
  submittedAt?: string | null;
  status: SubmissionStatus;
  files: SubmissionFile[];
  currentGrade?: SubmissionGrade | null;
  exerciseSuggestedScore?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmissionListParams extends PaginationParams {
  assignmentId?: number;
  studentId?: number;
  status?: SubmissionStatus | "";
  search?: string;
  latestOnly?: boolean;
}

export interface CreateSubmissionInput {
  assignmentId: number;
  textResponse?: string;
  files: File[];
  idempotencyKey?: string;
}

export * from "./aiFeedback";
