import { memo } from "react";
import {
  Activity,
  ArrowRightLeft,
  Ban,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  CalendarX,
  ClipboardCheck,
  Copy,
  Download,
  FileCheck2,
  FileEdit,
  FileUp,
  FileX2,
  Layers3,
  Mail,
  RefreshCw,
  School,
  ShieldAlert,
  SlidersHorizontal,
  ToggleRight,
  Upload,
  UserCheck,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { cn } from "@/shared/utils";
import { formatAuditAction } from "@/features/admin/utils/auditDisplay";

interface AuditActionBadgeProps {
  action: string;
  className?: string;
  showIcon?: boolean;
}

interface ActionConfig {
  label: string;
  className: string;
  icon: typeof Activity;
  iconColor: string;
}

const ACTION_CONFIGS: Record<string, ActionConfig> = {
  "User.Created": {
    label: "Create account",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: UserPlus,
    iconColor: "text-emerald-600",
  },
  "User.RoleChanged": {
    label: "Change role",
    className: "bg-purple-50 text-purple-700 border-purple-200/90",
    icon: ShieldAlert,
    iconColor: "text-purple-600",
  },
  "User.StatusChanged": {
    label: "Change status",
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: ToggleRight,
    iconColor: "text-amber-600",
  },
  "User.Updated": {
    label: "Update account",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "User.BulkImported": {
    label: "Bulk import accounts",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Upload,
    iconColor: "text-blue-600",
  },
  "User.ActivationResent": {
    label: "Resend activation",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: Mail,
    iconColor: "text-indigo-600",
  },
  "Audit.Exported": {
    label: "Export report",
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Download,
    iconColor: "text-teal-600",
  },
  "Attendance.Recorded": {
    label: "Record attendance",
    className: "bg-cyan-50 text-cyan-700 border-cyan-200/90",
    icon: ClipboardCheck,
    iconColor: "text-cyan-600",
  },
  "Course.AttendanceLimitChanged": {
    label: "Change attendance limit",
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: SlidersHorizontal,
    iconColor: "text-violet-600",
  },
  "Enrollment.Transferred": {
    label: "Transfer student",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: ArrowRightLeft,
    iconColor: "text-sky-600",
  },
  "User.GoogleUnlinked": {
    label: "Unlink Google account",
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: ShieldAlert,
    iconColor: "text-slate-600",
  },
  "StudentImport.Reviewed": {
    label: "Review import batch rows",
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: FileCheck2,
    iconColor: "text-violet-600",
  },
  "Attendance.SheetSaved": {
    label: "Save attendance sheet",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: ClipboardCheck,
    iconColor: "text-emerald-600",
  },
  "Assignment.Created": {
    label: "Create assignment",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileUp,
    iconColor: "text-sky-600",
  },
  "Assignment.StatusChanged": {
    label: "Change assignment status",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: ToggleRight,
    iconColor: "text-indigo-600",
  },
  "Assignment.DeadlineChanged": {
    label: "Change assignment deadline",
    className: "bg-amber-50 text-amber-700 border-amber-200/90",
    icon: CalendarClock,
    iconColor: "text-amber-600",
  },
  "Assignment.Deleted": {
    label: "Delete assignment",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "Grade.Graded": {
    label: "Grade submission",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: ClipboardCheck,
    iconColor: "text-emerald-600",
  },
  "Grade.Returned": {
    label: "Return grade to student",
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Mail,
    iconColor: "text-teal-600",
  },
  "SubmissionAiFeedback.Approved": {
    label: "Approve AI feedback",
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: FileCheck2,
    iconColor: "text-violet-600",
  },
  "Material.Deleted": {
    label: "Delete material",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "Catalog.DetailLabelChanged": {
    label: "Change question label",
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: SlidersHorizontal,
    iconColor: "text-slate-600",
  },
  "LearningEvidence.PlacementBackfilled": {
    label: "Backfill placement evidence",
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: RefreshCw,
    iconColor: "text-slate-600",
  },
  "LearningState.Rebuilt": {
    label: "Rebuild learning state",
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: RefreshCw,
    iconColor: "text-slate-600",
  },
  "Enrollment.Dropped": {
    label: "Remove student from class",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: ArrowRightLeft,
    iconColor: "text-rose-600",
  },
  "StudentImport.EnrolledToClass": {
    label: "Enroll students into class",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: UserCheck,
    iconColor: "text-indigo-600",
  },
  "StudentImport.Submitted": {
    label: "Submit import",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: FileUp,
    iconColor: "text-blue-600",
  },
  "StudentImport.Approved": {
    label: "Approve import",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: FileCheck2,
    iconColor: "text-emerald-600",
  },
  "StudentImport.Rejected": {
    label: "Reject import",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "StudentImport.Cancelled": {
    label: "Cancel import",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Class.TimetableRebuilt": {
    label: "Rebuild class timetable",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: RefreshCw,
    iconColor: "text-slate-500",
  },
  "Session.Cancelled": {
    label: "Cancel session",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: CalendarX,
    iconColor: "text-rose-600",
  },
  "Session.Completed": {
    label: "Complete session",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: CalendarCheck,
    iconColor: "text-emerald-600",
  },
  "Program.Created": {
    label: "Create program",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: Layers3,
    iconColor: "text-indigo-600",
  },
  "Program.Updated": {
    label: "Update program",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Program.Archived": {
    label: "Archive program",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Program.Restored": {
    label: "Restore program",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: RefreshCw,
    iconColor: "text-emerald-600",
  },
  "Program.Deleted": {
    label: "Delete program",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Program.Duplicated": {
    label: "Duplicate program",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Course.Created": {
    label: "Create course",
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: BookOpen,
    iconColor: "text-teal-600",
  },
  "Course.Updated": {
    label: "Update course",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Course.Archived": {
    label: "Archive course",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Course.Restored": {
    label: "Restore course",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: RefreshCw,
    iconColor: "text-emerald-600",
  },
  "Course.Deleted": {
    label: "Delete course",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Course.Duplicated": {
    label: "Duplicate course",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Class.Created": {
    label: "Create class",
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: School,
    iconColor: "text-indigo-600",
  },
  "Class.Updated": {
    label: "Update class",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Class.Archived": {
    label: "Archive class",
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Class.Deleted": {
    label: "Delete class",
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Class.Duplicated": {
    label: "Duplicate class",
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Class.MentorAssigned": {
    label: "Assign mentor",
    className: "bg-purple-50 text-purple-700 border-purple-200/90",
    icon: UserCheck,
    iconColor: "text-purple-600",
  },
  "Class.MentorRemoved": {
    label: "Remove mentor",
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: UserMinus,
    iconColor: "text-amber-600",
  },
  "Class.SessionsGenerated": {
    label: "Generate sessions",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: CalendarCheck,
    iconColor: "text-emerald-600",
  },
  "Session.Created": {
    label: "Create session",
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: CalendarClock,
    iconColor: "text-sky-600",
  },
  "Session.Rescheduled": {
    label: "Reschedule session",
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: RefreshCw,
    iconColor: "text-amber-600",
  },
};

const DEFAULT_CONFIG: ActionConfig = {
  label: "System action",
  className: "bg-slate-100 text-slate-700 border-slate-200",
  icon: Activity,
  iconColor: "text-slate-500",
};

export const AuditActionBadge = memo(function AuditActionBadge({
  action,
  className,
  showIcon = true,
}: AuditActionBadgeProps) {
  const config = ACTION_CONFIGS[action] ?? {
    ...DEFAULT_CONFIG,
    label: formatAuditAction(action),
  };
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shadow-xs transition-colors select-none",
        config.className,
        className,
      )}
    >
      {showIcon ? (
        <Icon
          className={cn("w-3.5 h-3.5 shrink-0", config.iconColor)}
          aria-hidden="true"
        />
      ) : null}
      <span className="truncate">{formatAuditAction(action)}</span>
    </span>
  );
});
