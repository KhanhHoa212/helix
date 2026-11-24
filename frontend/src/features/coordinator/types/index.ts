import type { PaginationParams } from "@/shared/types/api";
import type { ClassSetupIssueFilter } from "@/features/coordinator/types/dashboard";
export type {
  CoordinatorOverview,
  ClassSetupIssue,
  LiveResource,
} from "./dashboard";

export type ProgramStatus = "Draft" | "Active" | "Completed" | "Archived";
export type CourseStatus = "Active" | "Archived";
export type CourseLevel = "Beginner" | "Elementary" | "Intermediate";
export type ClassStatus = "Upcoming" | "InProgress" | "Completed" | "Archived";
export type AcademicTimeProgress =
  | "NotScheduled"
  | "BeforeStart"
  | "WithinPeriod"
  | "PeriodEnded";

export interface Program {
  timeProgress?: AcademicTimeProgress;
  id: number;
  name: string;
  description?: string | null;
  status: ProgramStatus;
  startDate?: string | null;
  endDate?: string | null;
  coordinatorId?: number | null;
  coordinatorName?: string | null;
  hopeSchoolLink?: string | null;
  coursesCount: number;
  classesCount: number;
  totalCapacity: number;
  activeEnrollmentsCount: number;
  upcomingSessionsCount: number;
  classesMissingMentorCount: number;
  classesMissingScheduleCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateProgramInput {
  newName: string;
  copyCourses: boolean;
  copyClassTemplates: boolean;
  copyWeeklySchedules: boolean;
  copyAssignments: boolean;
  copyMaterials: boolean;
}

export interface DuplicateProgramResult {
  createdProgramId: number;
  createdName: string;
  coursesCreatedCount: number;
  classesCreatedCount: number;
  weeklySchedulesCopiedCount: number;
  assignmentsCopiedCount: number;
  materialsCopiedCount: number;
}

export interface Course {
  programStartDate?: string | null;
  programEndDate?: string | null;
  id: number;
  programId: number;
  programStatus: ProgramStatus;
  programName?: string | null;
  name: string;
  level: CourseLevel;
  goal?: string | null;
  description?: string | null;
  status: CourseStatus;
  classesCount: number;
  totalCapacity: number;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  classesMissingMentorCount: number;
  classesMissingScheduleCount: number;
  nextSessionDate?: string | null;
  nextSessionStartTime?: string | null;
  operationalClassesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DuplicateCourseInput {
  targetProgramId: number;
  newName: string;
  copyClassTemplates: boolean;
  copyWeeklySchedules: boolean;
  copyAssignments: boolean;
  copyMaterials: boolean;
}

export interface DuplicateCourseResult {
  createdCourseId: number;
  createdName: string;
  targetProgramId: number;
  classesCreatedCount: number;
  weeklySchedulesCopiedCount: number;
  assignmentsCopiedCount: number;
  materialsCopiedCount: number;
}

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

export interface DuplicateClassInput {
  targetCourseId: number;
  newName: string;
  copyWeeklySchedule: boolean;
  copyAssignments: boolean;
  copyMaterials: boolean;
}

export interface DuplicateClassResult {
  createdClassId: number;
  createdName: string;
  targetCourseId: number;
  weeklyScheduleCopied: boolean;
  assignmentsCopiedCount: number;
  materialsCopiedCount: number;
}

export interface RebuildSessionsInput {
  expectedSessionsVersion: string;
  expectedClassUpdatedAt: string;
  meetingLink?: string | null;
  notes?: string | null;
  schedule?: ClassScheduleConfiguration;
}

export interface ClassScheduleConfiguration {
  startDate: string;
  endDate: string;
  slots: ClassScheduleSlot[];
}

export interface ClassSchedulePreviewInput {
  schedule: ClassScheduleConfiguration;
  meetingLink?: string | null;
  notes?: string | null;
}

export interface RebuildSessionsResult {
  deletedSessionsCount: number;
  createdSessionsCount: number;
}

export interface MentorOption {
  id: number;
  fullName: string;
  name?: string;
  email: string;
  phone?: string | null;
  avatarUrl?: string | null;
  assignedClassesCount: number;
  isAvailable: boolean;
  unavailableReason?: string | null;
}

export interface ProgramCourseSummary {
  id: number;
  name: string;
  level: CourseLevel;
  status: CourseStatus;
  goal?: string | null;
  classesCount: number;
  totalCapacity: number;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  classesMissingMentorCount: number;
  classesMissingScheduleCount: number;
  nextSessionDate?: string | null;
  nextSessionStartTime?: string | null;
}

export interface ProgramReadinessIssue {
  classId: number;
  className: string;
  courseId: number;
  courseName: string;
  missingMentor: boolean;
  missingSchedule: boolean;
}

export interface ProgramDetail {
  coursesCount?: number;
  timeProgress?: AcademicTimeProgress;
  id: number;
  name: string;
  description?: string | null;
  status: ProgramStatus;
  startDate?: string | null;
  endDate?: string | null;
  coordinatorId?: number | null;
  coordinatorName?: string | null;
  hopeSchoolLink?: string | null;
  createdAt: string;
  updatedAt: string;
  classesCount: number;
  totalCapacity: number;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  classesMissingMentorCount: number;
  classesMissingScheduleCount: number;
  nextSessionDate?: string | null;
  nextSessionStartTime?: string | null;
  courses: ProgramCourseSummary[];
  readinessIssues: ProgramReadinessIssue[];
}

export interface CourseClassSummary {
  id: number;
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
}

export interface CourseReadinessIssue {
  classId: number;
  className: string;
  missingMentor: boolean;
  missingSchedule: boolean;
}

export interface CourseDetail {
  programStartDate?: string | null;
  programEndDate?: string | null;
  id: number;
  programId: number;
  programStatus: ProgramStatus;
  programName?: string | null;
  name: string;
  level: CourseLevel;
  goal?: string | null;
  description?: string | null;
  status: CourseStatus;
  createdAt: string;
  updatedAt: string;
  classesCount: number;
  totalCapacity: number;
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  operationalClassesCount: number;
  assignedMentorsCount: number;
  scheduledClassesCount: number;
  classesMissingMentorCount: number;
  classesMissingScheduleCount: number;
  classes: CourseClassSummary[];
  readinessIssues: CourseReadinessIssue[];
}

export interface ClassSessionSummary {
  id: number;
  classId: number;
  sessionDate: string;
  startTime: string;
  endTime: string;
  status: "Upcoming" | "Done" | "Cancelled";
  meetingLink?: string | null;
  recordingLink?: string | null;
  notes?: string | null;
  title?: string | null;
  mentorId?: number | null;
  mentorName?: string | null;
}

export interface ClassDetail {
  periodValid?: boolean;
  programStartDate?: string | null;
  programEndDate?: string | null;
  mentorAvailable?: boolean;
  timeProgress?: AcademicTimeProgress;
  id: number;
  courseId: number;
  courseName: string;
  programId: number;
  programName: string;
  programStatus: ProgramStatus;
  courseStatus: CourseStatus;
  hasDeliveryStarted: boolean;
  canRebuildSessions: boolean;
  canReassignMentor: boolean;
  canGenerateSessions: boolean;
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
  activeEnrollmentsCount: number;
  sessionsCount: number;
  upcomingSessionsCount: number;
  completedSessionsCount: number;
  cancelledSessionsCount: number;
  nonCancelledSessionsCount: number;
  createdAt: string;
  updatedAt: string;
  upcomingSessions: ClassSessionSummary[];
  scheduleSlots?: ClassScheduleSlot[] | null;
  canDeletePermanently: boolean;
}

export interface ClassStudentSkillLevel {
  skill: string;
  level: string | null;
  heldLevel: string | null;
  status: string;
  score: number | null;
  confidence: number;
  source: string | null;
  measuredAt: string | null;
}

export interface ClassStudentProficiency {
  classId: number;
  className: string;
  studentId: number;
  studentName: string;
  currentLevel: string | null;
  latestLevel: string | null;
  levelHolding: boolean;
  measuredAt: string | null;
  skillLevels: ClassStudentSkillLevel[];
  learningGoals: string[];
  targetSkills: string[];
}

export interface ProgramListParams extends PaginationParams {
  status?: ProgramStatus | "";
  search?: string;
}

export interface CourseListParams extends PaginationParams {
  programId?: number;
  level?: CourseLevel | "";
  status?: CourseStatus | "";
  search?: string;
}

export interface ClassListParams extends PaginationParams {
  setupIssue?: ClassSetupIssueFilter;
  courseId?: number;
  programId?: number;
  mentorId?: number;
  status?: ClassStatus;
  search?: string;
}

export type ProgramInput = Omit<
  Program,
  | "timeProgress"
  | "id"
  | "coursesCount"
  | "classesCount"
  | "totalCapacity"
  | "activeEnrollmentsCount"
  | "upcomingSessionsCount"
  | "classesMissingMentorCount"
  | "classesMissingScheduleCount"
  | "createdAt"
  | "updatedAt"
  | "coordinatorName"
>;
export type CourseInput = Omit<
  Course,
  | "programStartDate"
  | "programEndDate"
  | "id"
  | "status"
  | "programName"
  | "programStatus"
  | "classesCount"
  | "totalCapacity"
  | "activeEnrollmentsCount"
  | "sessionsCount"
  | "upcomingSessionsCount"
  | "classesMissingMentorCount"
  | "classesMissingScheduleCount"
  | "nextSessionDate"
  | "nextSessionStartTime"
  | "operationalClassesCount"
  | "createdAt"
  | "updatedAt"
>;
export type ClassInput = Omit<
  ClassRecord,
  | "timeProgress"
  | "id"
  | "courseName"
  | "programId"
  | "programName"
  | "mentorName"
  | "activeEnrollmentsCount"
  | "sessionsCount"
  | "upcomingSessionsCount"
  | "nextSessionDate"
  | "nextSessionStartTime"
  | "createdAt"
  | "updatedAt"
>;

export interface RecurringScheduleInput {
  expectedClassUpdatedAt: string;
  meetingLink?: string | null;
  notes?: string | null;
}

export interface ClassSchedulePreview {
  preservesSessionIds: boolean;
  hasChanges: boolean;
  retainedCancelledSessionsCount: number;
  expectedSessionsVersion: string;
  expectedClassUpdatedAt: string;
  replacedSessionsCount: number;
  plannedSessionsCount: number;
  linkedMaterialsCount: number;
  linkedAssignmentsCount: number;
  canRebuild: boolean;
  blockedReason: string | null;
  firstSessions: ClassSessionSummary[];
}

/** The kind of record a "delete with all content" starts from. Matches the backend enum names. */
export type AcademicDeletionKind = "Program" | "Course" | "Class";

/**
 * What deleting a program, a course or a class together with its contents removes, what it only unlinks or keeps, and what
 * is still running (for the warning).
 */
export interface AcademicDeletionImpact {
  kind: AcademicDeletionKind;
  id: number;
  name: string;
  courses: number;
  classes: number;
  enrolledStudents: number;
  sessions: number;
  attendanceRecords: number;
  assignments: number;
  submissions: number;
  submittedStudentWork: number;
  assessmentsDetached: number;
  questionBanksDetached: number;
  materialsKept: number;
  operationalClasses: number;
  upcomingSessions: number;
  activeEnrollments: number;
}

export interface DeleteWithContentsResult {
  success: boolean;
  message: string;
  impact: AcademicDeletionImpact;
}
