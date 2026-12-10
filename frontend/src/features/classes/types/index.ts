import type { PaginationParams } from "@/shared/types/api";

export type ClassStatus = "Upcoming" | "InProgress" | "Completed" | "Archived";

export type AcademicTimeProgress =
  | "NotScheduled"
  | "BeforeStart"
  | "WithinPeriod"
  | "PeriodEnded";

export interface ClassScheduleSlot {
  dayOfWeek: string;
  startTime: string;
  endTime: string;
}

export interface ClassRecord {
  /** Server-defined operational gaps; absent data is not a readiness guarantee. */
  setupIssues?: Array<"Mentor" | "Period" | "Schedule"> | null;
  timeProgress?: AcademicTimeProgress;
  id: number;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  name: string;
  capacity: number;
  status: ClassStatus;
  mentorId?: number | null;
  mentorName?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  schedulePattern?: string | null;
  scheduleSlots?: ClassScheduleSlot[] | null;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  nextSessionDate?: string | null;
  nextSessionStartTime?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClassDetailSummary {
  id: number;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  name: string;
  capacity: number;
  status: ClassStatus;
  mentor?: {
    id: number;
    fullName: string;
    email: string;
    phone?: string | null;
    avatarUrl?: string | null;
  } | null;
  startDate?: string | null;
  endDate?: string | null;
  schedulePattern?: string | null;
  scheduleSlots?: ClassScheduleSlot[] | null;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  completedSessionsCount: number;
  cancelledSessionsCount: number;
  nonCancelledSessionsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SharedClassListParams extends PaginationParams {
  courseId?: number;
  programId?: number;
  mentorId?: number;
  status?: ClassStatus;
  search?: string;
}
