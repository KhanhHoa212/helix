export type ClassSetupIssueFilter = "All" | "Mentor" | "Schedule" | "Period";
export const setupFilters = ["All", "Mentor", "Period", "Schedule"] as const;
export function parseSetupFilter(
  value: string | null,
): ClassSetupIssueFilter | undefined {
  return setupFilters.find((filter) => filter === value);
}

export interface CoordinatorOverview {
  totalProgramsCount?: number;
  asOfUtc: string;
  weekStart: string;
  weekEnd: string;
  activeProgramsCount: number;
  draftProgramsCount: number;
  operationalClassesCount: number;
  assignedClassesCount: number;
  classesNeedingSetupCount: number;
  sessionsThisWeek: number;
  sessionsToday: number;
  activeEnrollmentSeats: number;
  weeklyActivity: Array<{ date: string; sessions: number }>;
  enrollmentByProgram: Array<{ name: string; seats: number }>;
  programs: Array<{
    id: number;
    name: string;
    classes: number;
    enrolled: number;
    capacity: number;
  }>;
  preparationClassesCount: number;
  preparation: ClassSetupIssue[];
  attention: ClassSetupIssue[];
  attentionCounts: {
    all: number;
    mentor: number;
    schedule: number;
    period: number;
  };
}

export interface ClassSetupIssue {
  mentorUnavailable?: boolean;
  periodInvalid?: boolean;
  classId: number;
  className: string;
  courseName: string;
  missingMentor: boolean;
  missingSchedule: boolean;
  missingPeriod: boolean;
  programName: string;
  programStatus: "Draft" | "Active" | "Completed" | "Archived";
  status: "Upcoming" | "InProgress" | "Completed" | "Archived";
  hasDeliveryStarted: boolean;
}

export interface LiveResource<T> {
  data: T | null | undefined;
  loading: boolean;
  error: boolean;
  retry: () => void;
}
