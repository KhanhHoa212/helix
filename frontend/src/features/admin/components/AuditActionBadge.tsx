import { memo } from "react";
import {
  Activity,
  Archive,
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
  className: string;
  icon: typeof Activity;
  iconColor: string;
}

const ACTION_CONFIGS: Record<string, ActionConfig> = {
  "Auth.AccountLocked": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: ShieldAlert,
    iconColor: "text-rose-600",
  },
  "Auth.LoginFailed": {
    className: "bg-amber-50 text-amber-700 border-amber-200/90",
    icon: ShieldAlert,
    iconColor: "text-amber-600",
  },
  "Auth.LoginSucceeded": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: UserCheck,
    iconColor: "text-emerald-600",
  },
  "Auth.RefreshTokenReuse": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: ShieldAlert,
    iconColor: "text-rose-600",
  },
  "User.Created": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: UserPlus,
    iconColor: "text-emerald-600",
  },
  "User.RoleChanged": {
    className: "bg-purple-50 text-purple-700 border-purple-200/90",
    icon: ShieldAlert,
    iconColor: "text-purple-600",
  },
  "User.StatusChanged": {
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: ToggleRight,
    iconColor: "text-amber-600",
  },
  "User.Updated": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "User.BulkImported": {
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Upload,
    iconColor: "text-blue-600",
  },
  "User.ActivationResent": {
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: Mail,
    iconColor: "text-indigo-600",
  },
  "Audit.Exported": {
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Download,
    iconColor: "text-teal-600",
  },
  "Audit.Archived": {
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Archive,
    iconColor: "text-teal-600",
  },
  "Audit.ArchiveDownloaded": {
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Download,
    iconColor: "text-teal-600",
  },
  "Attendance.Recorded": {
    className: "bg-cyan-50 text-cyan-700 border-cyan-200/90",
    icon: ClipboardCheck,
    iconColor: "text-cyan-600",
  },
  "Attendance.LegacyReviewRequired": {
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: ClipboardCheck,
    iconColor: "text-amber-600",
  },
  "HopeSchoolReport.SharingChanged": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: ToggleRight,
    iconColor: "text-slate-500",
  },
  "Course.AttendanceLimitChanged": {
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: SlidersHorizontal,
    iconColor: "text-violet-600",
  },
  "Enrollment.Transferred": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: ArrowRightLeft,
    iconColor: "text-sky-600",
  },
  "User.GoogleUnlinked": {
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: ShieldAlert,
    iconColor: "text-slate-600",
  },
  "StudentImport.Reviewed": {
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: FileCheck2,
    iconColor: "text-violet-600",
  },
  "Attendance.SheetSaved": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: ClipboardCheck,
    iconColor: "text-emerald-600",
  },
  "Assignment.Created": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileUp,
    iconColor: "text-sky-600",
  },
  "Assignment.StatusChanged": {
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: ToggleRight,
    iconColor: "text-indigo-600",
  },
  "Assignment.DeadlineChanged": {
    className: "bg-amber-50 text-amber-700 border-amber-200/90",
    icon: CalendarClock,
    iconColor: "text-amber-600",
  },
  "Assignment.Deleted": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "Grade.Graded": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: ClipboardCheck,
    iconColor: "text-emerald-600",
  },
  "Grade.Returned": {
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: Mail,
    iconColor: "text-teal-600",
  },
  "SubmissionAiFeedback.ReEvaluationRequested": {
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: FileCheck2,
    iconColor: "text-violet-600",
  },
  "SubmissionAiFeedback.Approved": {
    className: "bg-violet-50 text-violet-700 border-violet-200/90",
    icon: FileCheck2,
    iconColor: "text-violet-600",
  },
  "Material.Deleted": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "Catalog.DetailLabelChanged": {
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: SlidersHorizontal,
    iconColor: "text-slate-600",
  },
  "Catalog.StudentReportsResolved": {
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: SlidersHorizontal,
    iconColor: "text-slate-600",
  },
  "LearningEvidence.PlacementBackfilled": {
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: RefreshCw,
    iconColor: "text-slate-600",
  },
  "LearningState.Rebuilt": {
    className: "bg-slate-50 text-slate-700 border-slate-200/90",
    icon: RefreshCw,
    iconColor: "text-slate-600",
  },
  "Enrollment.Dropped": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: ArrowRightLeft,
    iconColor: "text-rose-600",
  },
  "StudentImport.EnrolledToClass": {
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: UserCheck,
    iconColor: "text-indigo-600",
  },
  "StudentImport.Submitted": {
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: FileUp,
    iconColor: "text-blue-600",
  },
  "StudentImport.Approved": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: FileCheck2,
    iconColor: "text-emerald-600",
  },
  "StudentImport.Rejected": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: FileX2,
    iconColor: "text-rose-600",
  },
  "StudentImport.Cancelled": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Class.TimetableRebuilt": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: RefreshCw,
    iconColor: "text-slate-500",
  },
  "Session.Cancelled": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: CalendarX,
    iconColor: "text-rose-600",
  },
  "Session.Completed": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: CalendarCheck,
    iconColor: "text-emerald-600",
  },
  "Program.Created": {
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: Layers3,
    iconColor: "text-indigo-600",
  },
  "Program.Updated": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Program.Archived": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Program.Restored": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: RefreshCw,
    iconColor: "text-emerald-600",
  },
  "Program.Deleted": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Program.DeletedWithContents": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Program.Duplicated": {
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Course.Created": {
    className: "bg-teal-50 text-teal-700 border-teal-200/90",
    icon: BookOpen,
    iconColor: "text-teal-600",
  },
  "Course.Updated": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Course.Archived": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Course.Restored": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: RefreshCw,
    iconColor: "text-emerald-600",
  },
  "Course.Deleted": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Course.DeletedWithContents": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Course.Duplicated": {
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Class.Created": {
    className: "bg-indigo-50 text-indigo-700 border-indigo-200/90",
    icon: School,
    iconColor: "text-indigo-600",
  },
  "Class.Updated": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: FileEdit,
    iconColor: "text-sky-600",
  },
  "Class.Archived": {
    className: "bg-slate-100 text-slate-700 border-slate-200",
    icon: Ban,
    iconColor: "text-slate-500",
  },
  "Class.Deleted": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Class.DeletedWithContents": {
    className: "bg-rose-50 text-rose-700 border-rose-200/90",
    icon: Ban,
    iconColor: "text-rose-600",
  },
  "Class.Duplicated": {
    className: "bg-blue-50 text-blue-700 border-blue-200/90",
    icon: Copy,
    iconColor: "text-blue-600",
  },
  "Class.MentorAssigned": {
    className: "bg-purple-50 text-purple-700 border-purple-200/90",
    icon: UserCheck,
    iconColor: "text-purple-600",
  },
  "Class.MentorRemoved": {
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: UserMinus,
    iconColor: "text-amber-600",
  },
  "Class.SessionsGenerated": {
    className: "bg-emerald-50 text-emerald-700 border-emerald-200/90",
    icon: CalendarCheck,
    iconColor: "text-emerald-600",
  },
  "Session.Created": {
    className: "bg-sky-50 text-sky-700 border-sky-200/90",
    icon: CalendarClock,
    iconColor: "text-sky-600",
  },
  "Session.Rescheduled": {
    className: "bg-amber-50 text-amber-800 border-amber-200/90",
    icon: RefreshCw,
    iconColor: "text-amber-600",
  },
};

const DEFAULT_CONFIG: ActionConfig = {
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
