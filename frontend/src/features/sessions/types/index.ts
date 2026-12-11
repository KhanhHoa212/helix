import type { PaginationParams } from "@/shared/types/api";

export type SessionStatus = "Upcoming" | "Done" | "Cancelled";

export interface Session {
  id: number;
  classId: number;
  className: string;
  mentorId: number;
  mentorName: string;
  sessionDate: string;
  startTime: string;
  endTime: string;
  status: SessionStatus;
  title?: string | null;
  meetingLink?: string | null;
  hasMeetingLink?: boolean;
  recordingLink?: string | null;
  notes?: string | null;
  materialsCount?: number;
  assignmentsCount?: number;
  classSessionNumber?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionListParams extends PaginationParams {
  classId?: number;
  courseId?: number;
  programId?: number;
  mentorId?: number;
  fromDate?: string;
  toDate?: string;
  status?: SessionStatus | "";
  notStartedOnly?: boolean;
  notEndedOnly?: boolean;
  excludeCancelled?: boolean;
}

export interface SessionInput {
  classId: number;
  mentorId: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink?: string | null;
  notes?: string | null;
}

export interface SessionScheduleInput {
  mentorId: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  meetingLink?: string | null;
  expectedUpdatedAt: string;
}

export interface TeachingDetailsInput {
  title?: string | null;
  meetingLink?: string | null;
  recordingLink?: string | null;
  notes?: string | null;
  expectedUpdatedAt: string;
}

export interface SessionOption {
  id: number;
  name: string;
}

export interface SessionClassOption extends SessionOption {
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  canSchedule: boolean;
}

export interface SessionOptions {
  classes: SessionClassOption[];
  mentors: SessionOption[];
}
