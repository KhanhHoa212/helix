import {
  BookCheck,
  BrainCircuit,
  CalendarClock,
  CalendarDays,
  ClipboardCheck,
  FileSpreadsheet,
  FileWarning,
  FolderInput,
  ListChecks,
  NotebookPen,
  Sparkles,
  UserX,
  type LucideIcon,
} from "lucide-react";
import type {
  RoleMonitoringField,
  RoleMonitoringKey,
  RoleMonitoringRole,
} from "@/features/role-monitoring/api/roleMonitoringApi";

export interface RoleItemConfig {
  icon: LucideIcon;
  /** Where the role handles this function. */
  to: string;
  /** The counts worth showing for this role, in order. */
  facts: RoleMonitoringField[];
  /** The copy group under `admin:taskMonitoring.items`; a student reads different words for the same function. */
  copy: string;
}

export interface RoleTile {
  key: RoleMonitoringKey;
  field: RoleMonitoringField;
  /** Copy key under `admin:taskMonitoring.tiles`. */
  label: string;
  icon: LucideIcon;
  /** A non-zero value is a problem (amber) or a to-do (brand). */
  tone: "warning" | "danger" | "brand";
}

export interface RoleConfig {
  items: Partial<Record<RoleMonitoringKey, RoleItemConfig>>;
  tiles: RoleTile[];
}

const calendar = (to: string): RoleItemConfig => ({
  icon: CalendarDays,
  to,
  facts: [],
  copy: "googleCalendar",
});

/** The same function sits behind the same icon in every role; only links and words change. */
export const ROLE_CONFIG: Record<RoleMonitoringRole, RoleConfig> = {
  mentor: {
    items: {
      attendance: {
        icon: ClipboardCheck,
        to: "/mentor/attendance",
        facts: ["waiting", "attention", "done"],
        copy: "attendance",
      },
      grading: {
        icon: NotebookPen,
        to: "/mentor/grading",
        facts: ["waiting", "attention", "done"],
        copy: "grading",
      },
      aiFeedback: {
        icon: Sparkles,
        to: "/mentor/grading",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "aiFeedback",
      },
      scheduledAssignments: {
        icon: CalendarClock,
        to: "/mentor/assignments",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "scheduledAssignments",
      },
      attendanceExports: {
        icon: FileSpreadsheet,
        to: "/mentor/classes",
        facts: ["waiting", "failed", "done"],
        copy: "attendanceExports",
      },
      googleCalendar: calendar("/profile"),
    },
    tiles: [
      {
        key: "attendance",
        field: "attention",
        label: "notTaken",
        icon: ClipboardCheck,
        tone: "warning",
      },
      {
        key: "grading",
        field: "waiting",
        label: "toGrade",
        icon: NotebookPen,
        tone: "brand",
      },
      {
        key: "aiFeedback",
        field: "attention",
        label: "toReview",
        icon: Sparkles,
        tone: "brand",
      },
      {
        key: "scheduledAssignments",
        field: "waiting",
        label: "scheduled",
        icon: CalendarClock,
        tone: "brand",
      },
    ],
  },
  coordinator: {
    items: {
      importReviews: {
        icon: FolderInput,
        to: "/coordinator/import-reviews",
        facts: ["waiting", "attention", "done"],
        copy: "importReviews",
      },
      questionBank: {
        icon: BrainCircuit,
        to: "/coordinator/question-bank",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "questionBank",
      },
      attendance: {
        icon: ClipboardCheck,
        to: "/coordinator/sessions",
        facts: ["waiting", "attention", "done"],
        copy: "attendance",
      },
      grading: {
        icon: NotebookPen,
        to: "/coordinator/classes",
        facts: ["waiting", "attention", "done"],
        copy: "grading",
      },
      aiFeedback: {
        icon: Sparkles,
        to: "/coordinator/classes",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "aiFeedback",
      },
      scheduledAssignments: {
        icon: CalendarClock,
        to: "/coordinator/classes",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "scheduledAssignments",
      },
      attendanceExports: {
        icon: FileSpreadsheet,
        to: "/coordinator/classes",
        facts: ["waiting", "failed", "done"],
        copy: "attendanceExports",
      },
      googleCalendar: calendar("/profile"),
    },
    tiles: [
      {
        key: "importReviews",
        field: "waiting",
        label: "listsToReview",
        icon: FolderInput,
        tone: "brand",
      },
      {
        key: "questionBank",
        field: "attention",
        label: "aiResultsToReview",
        icon: BrainCircuit,
        tone: "brand",
      },
      {
        key: "attendance",
        field: "attention",
        label: "notTaken",
        icon: ClipboardCheck,
        tone: "warning",
      },
      {
        key: "grading",
        field: "attention",
        label: "gradingLate",
        icon: NotebookPen,
        tone: "warning",
      },
    ],
  },
  student: {
    items: {
      assignments: {
        icon: ListChecks,
        to: "/student/assignments",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "assignments",
      },
      grading: {
        icon: BookCheck,
        to: "/student/grades",
        facts: ["waiting", "done"],
        copy: "studentGrading",
      },
      aiFeedback: {
        icon: Sparkles,
        to: "/student/grades",
        facts: ["waiting", "failed", "done"],
        copy: "studentAiFeedback",
      },
      absences: {
        icon: UserX,
        to: "/student/attendance",
        facts: ["waiting", "attention", "failed", "done"],
        copy: "absences",
      },
      googleCalendar: calendar("/profile"),
    },
    tiles: [
      {
        key: "assignments",
        field: "waiting",
        label: "dueSoon",
        icon: ListChecks,
        tone: "brand",
      },
      {
        key: "assignments",
        field: "attention",
        label: "overdue",
        icon: FileWarning,
        tone: "warning",
      },
      {
        key: "grading",
        field: "waiting",
        label: "waitingGrade",
        icon: BookCheck,
        tone: "brand",
      },
      {
        key: "absences",
        field: "waiting",
        label: "absences",
        icon: UserX,
        tone: "warning",
      },
    ],
  },
  hopeSchool: {
    items: {
      studentLists: {
        icon: FolderInput,
        to: "/hope-school-rep/import/history",
        facts: ["waiting", "failed", "done"],
        copy: "studentLists",
      },
      attendanceRisk: {
        icon: UserX,
        to: "/hope-school-rep/students",
        facts: ["waiting", "attention", "failed"],
        copy: "attendanceRisk",
      },
      missedWork: {
        icon: FileWarning,
        to: "/hope-school-rep/students",
        facts: ["waiting", "attention", "done"],
        copy: "missedWork",
      },
    },
    tiles: [
      {
        key: "studentLists",
        field: "waiting",
        label: "listsWaiting",
        icon: FolderInput,
        tone: "brand",
      },
      {
        key: "attendanceRisk",
        field: "failed",
        label: "overLimit",
        icon: UserX,
        tone: "danger",
      },
      {
        key: "attendanceRisk",
        field: "attention",
        label: "atLimit",
        icon: UserX,
        tone: "warning",
      },
      {
        key: "missedWork",
        field: "waiting",
        label: "missedWork",
        icon: FileWarning,
        tone: "warning",
      },
    ],
  },
};

/**
 * How much of a function's recent work is finished: `done` counts over `done` plus `open` counts. Only where both
 * sides count the same kind of work; other functions show no share.
 */
export const ITEM_PROGRESS: Partial<
  Record<
    RoleMonitoringKey,
    { done: RoleMonitoringField[]; open: RoleMonitoringField[] }
  >
> = {
  attendance: { done: ["done"], open: ["attention", "failed"] },
  grading: { done: ["done"], open: ["waiting"] },
  scheduledAssignments: { done: ["done"], open: ["attention", "failed"] },
  attendanceExports: { done: ["done"], open: ["failed"] },
  importReviews: { done: ["done"], open: ["waiting"] },
  studentLists: { done: ["done", "failed"], open: ["waiting"] },
  questionBank: { done: ["done"], open: ["failed"] },
};

/** Which count a reason talks about, so its sentence can pluralise on it. */
export const REASON_COUNT: Record<string, RoleMonitoringField | "stuck"> = {
  notTaken: "attention",
  notFinalized: "failed",
  gradingLate: "attention",
  stuck: "stuck",
  failed: "failed",
  reviewLate: "attention",
  scheduleFailed: "failed",
  overdue: "attention",
  waitingLong: "attention",
  rejected: "failed",
  review: "attention",
  missed: "failed",
  overLimit: "failed",
  atLimit: "attention",
  manyMissed: "attention",
};

/** Route of each role's page, for the menu and the links between roles' pages. */
export const ROLE_MONITORING_PATH: Record<RoleMonitoringRole, string> = {
  coordinator: "/coordinator/task-monitoring",
  mentor: "/mentor/task-monitoring",
  student: "/student/task-monitoring",
  hopeSchool: "/hope-school-rep/task-monitoring",
};
