import { CalendarClock, FileText, Layers } from "lucide-react";
import type { AssignmentDto } from "@/features/mentor/learning/types";
import { getAssignmentStatusConfig } from "./assignmentStatus";

interface MentorAssignmentListCardProps {
  assignment: AssignmentDto;
  isSelected: boolean;
  onSelect: (assignment: AssignmentDto) => void;
}

export function MentorAssignmentListCard({
  assignment,
  isSelected,
  onSelect,
}: MentorAssignmentListCardProps) {
  const statusConfig = getAssignmentStatusConfig(
    assignment.status,
    assignment.isPastDue,
  );

  const formattedDeadline = new Date(assignment.deadline).toLocaleString(
    "vi-VN",
    {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
  );

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(assignment)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(assignment);
        }
      }}
      className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border p-3.5 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
        isSelected
          ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs"
          : "border-slate-200/90 bg-white hover:border-emerald-300 hover:bg-slate-50/60 shadow-2xs"
      }`}
    >
      <div className="space-y-2">
        {/* Top: Class name / Skill Area + Status Badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-emerald-800">
              <span className="truncate">{assignment.className}</span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center rounded-md bg-emerald-100/70 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                {assignment.skillAreaName}
              </span>
            </div>
            <h3
              className="mt-1 truncate text-xs font-black tracking-tight text-slate-900 sm:text-sm"
              title={assignment.title}
            >
              {assignment.title}
            </h3>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusConfig.badgeClass}`}
          >
            {statusConfig.icon}
            <span>{statusConfig.label}</span>
          </span>
        </div>

        {/* Info: Deadline & Rules */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1 text-slate-600">
            <CalendarClock className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            <span>Hạn: {formattedDeadline}</span>
          </span>
        </div>
      </div>

      {/* Footer: Max score, allow resubmission & selection indicator */}
      <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px]">
        <div className="flex items-center gap-2 text-slate-500">
          <span className="font-semibold text-slate-700">
            {assignment.maxScore} điểm
          </span>
          <span className="text-slate-300">·</span>
          <span>Tối đa {assignment.maxSubmissionFiles} file</span>
        </div>

        {isSelected ? (
          <span className="font-bold text-emerald-700 text-[11px]">
            Đang xem ▸
          </span>
        ) : (
          <span className="text-slate-400 group-hover:text-emerald-600 transition-colors">
            Chi tiết →
          </span>
        )}
      </div>
    </div>
  );
}
