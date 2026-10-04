import type { PagedResponse } from "@/shared/types/api";

export interface MonitoringParams {
  programId?: number;
  courseId?: number;
  weeks: number;
  pageNumber: number;
  pageSize: number;
}

export function readMonitoringScope(params: URLSearchParams): MonitoringParams {
  const id = (key: string) => {
    const value = Number(params.get(key));
    return Number.isSafeInteger(value) && value > 0 ? value : undefined;
  };
  return {
    programId: id("programId"),
    courseId: id("courseId"),
    weeks: params.get("weeks") === "4" ? 4 : 8,
    pageNumber: Math.min(id("page") ?? 1, 21474836),
    pageSize: [20, 50, 100].includes(id("pageSize") ?? 0)
      ? id("pageSize")!
      : 20,
  };
}
export interface ClassOperation {
  classId: number;
  name: string;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  status: string;
  enrollmentSeats: number;
  capacity: number;
  mentorName: string | null;
  missingMentor: boolean;
  missingSchedule: boolean;
  missingPeriod: boolean;
  sessions: number;
  upcomingSessions: number;
}
export interface CoordinatorOperations {
  asOfUtc: string;
  operationalClasses: number;
  inProgressClasses: number;
  preparationClasses: number;
  enrollmentSeats: number;
  uniqueStudents: number;
  capacity: number;
  mentorAssigned: number;
  scheduleConfigured: number;
  missingPeriod: number;
  withoutSessions: number;
  upcomingSessions: number;
  completedSessions: number;
  cancelledSessions: number;
  classes: PagedResponse<ClassOperation>;
  mentorLoad: Array<{
    mentorId: number;
    name: string;
    classes: number;
    enrollmentSeats: number;
  }>;
}

export interface AttendanceCounts {
  present: number;
  late: number;
  absent: number;
  excused: number;
  unrecorded: number;
}
export interface AssignmentCounts {
  missing: number;
  awaitingGrade: number;
  unreleased: number;
  returned: number;
}
export interface LearningEvidence {
  attendance: AttendanceCounts;
  assignments: AssignmentCounts;
}
export interface ClassLearning extends LearningEvidence {
  classId: number;
  name: string;
  courseName: string;
  programName: string;
}
export interface StudentLearningEvidence extends LearningEvidence {
  studentId: number;
  name: string;
  classId: number;
  className: string;
  courseName: string;
  programName: string;
}
export interface CoordinatorLearning extends LearningEvidence {
  asOfUtc: string;
  fromDate: string;
  toDate: string;
  trend: Array<LearningEvidence & { weekStart: string }>;
  classes: PagedResponse<ClassLearning>;
  awaitingGrade: number;
  unreleased: number;
  mentorQueue: Array<{
    mentorId: number | null;
    name: string;
    awaitingGrade: number;
    unreleased: number;
  }>;
  eligibilityNote: string;
}
export interface CoordinatorStudentEvidence {
  asOfUtc: string;
  fromDate: string;
  toDate: string;
  students: PagedResponse<StudentLearningEvidence>;
  eligibilityNote: string;
}

export function attendanceTotals(counts: AttendanceCounts) {
  const recorded =
    counts.present + counts.late + counts.absent + counts.excused;
  return {
    recorded,
    attended: counts.present + counts.late,
    expected: recorded + counts.unrecorded,
  };
}
export function assignmentTotal(counts: AssignmentCounts) {
  return (
    counts.missing + counts.awaitingGrade + counts.unreleased + counts.returned
  );
}
