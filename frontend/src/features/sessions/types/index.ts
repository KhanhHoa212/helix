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
  meetingLink?: string | null;
  recordingLink?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionListParams extends PaginationParams {
  classId?: number;
  fromDate?: string;
  toDate?: string;
  status?: SessionStatus | "";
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
  meetingLink?: string | null;
  recordingLink?: string | null;
  notes?: string | null;
  expectedUpdatedAt: string;
}

export interface SessionOption {
  id: number;
  name: string;
}

export interface SessionOptions {
  classes: SessionOption[];
  mentors: SessionOption[];
}
