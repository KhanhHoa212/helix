export interface CoordinatorOverview {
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
  attention: Array<{
    classId: number;
    className: string;
    courseName: string;
    missingMentor: boolean;
    missingSchedule: boolean;
    missingPeriod: boolean;
  }>;
}
