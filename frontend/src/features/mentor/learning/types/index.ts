import type { PagedResponse } from "@/shared/types";

export type SessionStatus = "Upcoming" | "Done" | "Cancelled";
export type AssignmentStatus = "Draft" | "Published" | "PastDue" | "Closed";
export type SubmissionStatus =
  | "NotSubmitted"
  | "Submitted"
  | "Late"
  | "Graded"
  | "Returned";
export type AttendanceStatus = "Present" | "Late" | "Absent" | "Excused";
export type MaterialFileType = "Pdf" | "Docx" | "Video" | "Link";
export type MaterialLevel = "Beginner" | "Elementary" | "Intermediate" | "All";

export interface SessionDto {
  id: number;
  classId: number;
  className: string;
  mentorId?: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  meetingLink?: string;
  recordingLink?: string;
  notes?: string;
  updatedAt: string;
}

export interface AssignmentDto {
  id: number;
  classId: number;
  className: string;
  title: string;
  instructions?: string;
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
  updatedAt: string;
}

export interface SubmissionDto {
  id: number;
  assignmentId: number;
  assignmentTitle: string;
  studentId: number;
  studentName: string;
  attemptNumber: number;
  textResponse?: string;
  submittedAt?: string;
  status: SubmissionStatus;
  files: SubmissionFileDto[];
  updatedAt: string;
  currentGrade?: SubmissionGradeDto;
}

export interface SubmissionFileDto {
  id: number;
  fileName: string;
  fileSize?: number;
}
export interface SubmissionGradeDto {
  id: number;
  score: number;
  feedback: string;
  changeReason?: string;
  gradedAt: string;
}
export interface GradeHistoryDto extends SubmissionGradeDto {
  submissionId: number;
  isCurrent: boolean;
  gradedBy: number;
}

export interface AttendanceDto {
  id?: number;
  sessionId: number;
  studentId: number;
  studentName: string;
  status: AttendanceStatus;
  note?: string;
  isRecorded: boolean;
  isLocked: boolean;
  updatedAt?: string;
}

export type SessionPage = PagedResponse<SessionDto>;
export type AssignmentPage = PagedResponse<AssignmentDto>;
export type SubmissionPage = PagedResponse<SubmissionDto>;

export interface SessionListParams {
  pageNumber: number;
  pageSize: number;
  status?: SessionStatus;
}

export interface AssignmentListParams {
  pageNumber: number;
  pageSize: number;
  status?: AssignmentStatus;
  classId?: number;
}

export interface AssignmentOption {
  id: number;
  name: string;
}
export interface AssignmentOptions {
  classes: AssignmentOption[];
  skillAreas: AssignmentOption[];
}

export interface AssignmentInput {
  classId: number;
  title: string;
  instructions?: string;
  skillAreaId: number;
  deadline: string;
  maxScore: number;
  allowLateSubmission: boolean;
  latePenaltyPercent: number;
  allowResubmission: boolean;
  maxResubmissionCount: number;
  maxSubmissionFiles: number;
}

export interface AssignmentAttachmentDto {
  id: number;
  assignmentId: number;
  fileName: string;
  createdAt: string;
}
export interface AccessUrlResponse {
  url: string;
  expiresInMinutes: number;
}

export interface MaterialDto {
  id: number;
  title: string;
  description?: string;
  fileType: MaterialFileType;
  fileSize?: number;
  skillAreaId: number;
  skillAreaName: string;
  level: MaterialLevel;
  classId: number;
}
export type MaterialPage = PagedResponse<MaterialDto>;
export interface SessionMaterialDto {
  material: MaterialDto;
  displayOrder: number;
  attachedAt: string;
}
