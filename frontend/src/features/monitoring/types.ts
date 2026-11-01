import type { PagedResponse } from "@/shared/types/api";

export interface MonitoringParams {
  overview?: boolean;
  programId?: number;
  courseId?: number;
  classId?: number;
  studentId?: number;
  fromDate?: string;
  toDate?: string;
  search?: string;
  problem?: string;
  sort?: string;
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
    classId: id("classId"),
    studentId: id("studentId"),
    fromDate: /^\d{4}-\d{2}-\d{2}$/.test(params.get("fromDate") ?? "")
      ? params.get("fromDate")!
      : undefined,
    toDate: /^\d{4}-\d{2}-\d{2}$/.test(params.get("toDate") ?? "")
      ? params.get("toDate")!
      : undefined,
    search: params.get("search") || undefined,
    problem: params.get("problem") || undefined,
    sort: params.get("sort") || undefined,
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
  deliveryState?: "Started" | "PastEnd" | "NotStarted";
  statusNeedsReview?: boolean;
  periodIssue?: "ProgramMissing" | "ClassMissing" | "OutsideProgram" | null;
  enrollmentSeats: number;
  capacity: number;
  mentorName: string | null;
  missingMentor: boolean;
  missingSchedule: boolean;
  missingPeriod: boolean;
  missingSessions: boolean;
  isTeachingSetupComplete: boolean;
  sessions: number;
  upcomingSessions: number;
  nonCancelledSessions: number;
  startDate?: string | null;
  endDate?: string | null;
}
export interface CoordinatorOperations {
  attentionCounts?: Record<string, number>;
  context?: MonitoringContext;
  asOfUtc: string;
  operationalClasses: number;
  pastEndClasses?: number;
  statusReviewClasses?: number;
  inProgressClasses: number;
  inProgressMissingSetup: number;
  upcomingClasses: number;
  upcomingMissingSetup: number;
  teachingSetupCompleteCount: number;
  enrollmentSeats: number;
  inProgressSeats: number;
  upcomingSeats: number;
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
  mentorLoad?: Array<{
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
  unattributedRecords?: number;
  legacyRecords?: number;
  needsReviewRecords?: number;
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
  enrollmentSeats?: number;
  capacity?: number;
  attentionStudents?: number;
  currentMentorName: string | null;
  classId: number;
  name: string;
  courseName: string;
  programName: string;
}
export interface StudentLearningEvidence extends LearningEvidence {
  lowResults?: number;
  hasEvidence?: boolean;
  studentId: number;
  name: string;
  classId: number;
  className: string;
  courseName: string;
  programName: string;
}
export interface MonitoringDashboard {
  scopeClasses: number;
  uniqueStudents: number;
  studentsWithEvidence: number;
  meanPercent: number | null;
  gradeSamples: number;
  gradedStudents: number;
  attentionStudents: number;
  attentionRows: number;
  attention: Array<{
    studentId: number;
    name: string;
    classId: number;
    className: string;
    courseName: string;
    programName: string;
    missingAssignments: number;
    lowResults: number;
    absences: number;
    absenceLimit: number | null;
  }>;
  classGrades: Array<{
    classId: number;
    meanPercent: number | null;
    samples: number;
  }>;
  endedSessions: number;
  confirmedSessions: number;
}
export interface CoordinatorLearning extends LearningEvidence {
  dashboard?: MonitoringDashboard;
  attentionCounts?: Record<string, number>;
  context?: MonitoringContext;
  asOfUtc: string;
  fromDate: string;
  toDate: string;
  trend: Array<LearningEvidence & { weekStart: string }>;
  classes: PagedResponse<ClassLearning>;
  awaitingGrade: number;
  unreleased: number;
  queueAvailable?: boolean;
  mentorQueue: Array<{
    mentorId: number | null;
    name: string;
    awaitingGrade: number;
    unreleased: number;
  }>;
  eligibilityNote: string;
}
export interface CoordinatorStudentEvidence {
  attentionCounts?: Record<string, number>;
  summary?: {
    uniqueStudents: number;
    studentClassRows: number;
    recordedAbsences: number;
    missingAssignments: number;
    unrecordedAttendance: number;
    studentsWithEvidence: number;
    studentsWithoutEvidence: number;
  };
  context?: MonitoringContext;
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

export interface MonitoringContext {
  mode: string;
  evaluatedAtUtc: string;
  fromDate: string | null;
  toDate: string | null;
  programId: number | null;
  courseId: number | null;
  classId: number | null;
  timeZone: string;
  rulesVersion: string;
  includesCurrentDay: boolean;
}
export interface MonitoringAttendanceRow {
  classId?: number;
  className?: string;
  sessionId: number;
  studentId: number;
  studentName: string;
  title: string | null;
  date: string;
  startTime: string;
  endTime: string;
  status: string | null;
  legacyRecord: boolean;
  recordingSource?:
    | "NoRecord"
    | "Legacy"
    | "Unattributed"
    | "Staff"
    | "NeedsReview";
  recordedAt: string | null;
  recordedById?: number | null;
  recorderName?: string | null;
}
export interface MonitoringAssignmentRow {
  classId?: number;
  className?: string;
  assignmentId: number;
  studentId: number;
  studentName: string;
  title: string;
  deadline: string;
  submissionId: number | null;
  submittedAt: string | null;
  status: "Missing" | "AwaitingGrade" | "Unreleased" | "Returned";
  returnedScorePercent: number | null;
  returnedFeedback: string | null;
}
export interface MonitoringEvidence {
  publishedMeanPercent?: number | null;
  publishedResults?: number;
  lowResults?: number;
  cumulativeAbsences?: number;
  absenceLimit?: number | null;
  context: MonitoringContext;
  attendance: AttendanceCounts;
  assignments: AssignmentCounts;
  attendanceRows: PagedResponse<MonitoringAttendanceRow> | null;
  assignmentRows: PagedResponse<MonitoringAssignmentRow> | null;
}
export interface MonitoringSelection {
  classId: number;
  sessionId?: number;
  sessionDate?: string;
  startTime?: string;
  endTime?: string;
  studentId?: number;
  name: string;
  className: string;
}

export interface LiveResource<T> {
  data: T | null;
  loading: boolean;
  error: boolean;
  retry: () => void;
}

export interface MonitoringQueueRow {
  submissionId: number;
  assignmentId: number;
  assignmentName: string;
  classId: number;
  className: string;
  courseName: string;
  programName: string;
  studentId: number;
  studentName: string;
  mentorName: string | null;
  deadline: string;
  submittedAt: string | null;
  state: "AwaitingGrade" | "Unreleased";
}

export type MonitoringInsightKind =
  | "attendance"
  | "assignments"
  | "grades"
  | "teaching"
  | "attention";
export interface MonitoringInsight {
  attention?: PagedResponse<MonitoringDashboard["attention"][number]> | null;
  attentionStudents?: number;
  context: MonitoringContext;
  evidence: MonitoringEvidence | null;
  skills: Array<{ skill: string; meanPercent: number; samples: number }>;
  mentors: PagedResponse<{
    mentorId: number;
    name: string;
    sessions: number;
    completed: number;
    scheduledMinutes: number;
  }> | null;
  sessions: PagedResponse<{
    sessionId: number;
    classId: number;
    className: string;
    mentorName: string;
    date: string;
    startTime: string;
    endTime: string;
  }> | null;
  endedSessions: number;
  completedSessions: number;
  scheduledMinutes: number;
}
