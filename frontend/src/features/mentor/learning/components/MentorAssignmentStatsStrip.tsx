import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  FileEdit,
  Send,
  SquareX,
} from "lucide-react";
import type { AssignmentDto } from "@/features/mentor/learning/types";

interface MentorAssignmentStatsStripProps {
  totalCount: number;
  items: AssignmentDto[];
  isLoading?: boolean;
}

export function MentorAssignmentStatsStrip({
  totalCount,
  items,
  isLoading,
}: MentorAssignmentStatsStripProps) {
  const draftCount = items.filter((item) => item.status === "Draft").length;
  const publishedCount = items.filter((item) => item.status === "Published").length;
  const pastDueCount = items.filter(
    (item) => item.isPastDue || item.status === "PastDue",
  ).length;
  const closedCount = items.filter((item) => item.status === "Closed").length;

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {/* Total count */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-white px-3 py-1.5 shadow-2xs">
        <BookOpenCheck className="h-4 w-4 text-emerald-600 shrink-0" />
        <span className="text-xs text-slate-500 font-medium">Tổng số:</span>
        <span className="text-xs font-black text-slate-900">
          {isLoading ? "—" : totalCount}
        </span>
      </div>

      {/* Draft count on page */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-3 py-1.5 shadow-2xs">
        <FileEdit className="h-4 w-4 text-slate-500 shrink-0" />
        <span className="text-xs text-slate-600 font-medium">Bản nháp:</span>
        <span className="text-xs font-black text-slate-800">
          {isLoading ? "—" : draftCount}
        </span>
      </div>

      {/* Published count on page */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 shadow-2xs">
        <Send className="h-4 w-4 text-emerald-600 shrink-0" />
        <span className="text-xs text-emerald-700 font-medium">Đã giao:</span>
        <span className="text-xs font-black text-emerald-900">
          {isLoading ? "—" : publishedCount}
        </span>
      </div>

      {/* Past due count on page */}
      {pastDueCount > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 shadow-2xs">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          <span className="text-xs text-amber-700 font-medium">Quá hạn:</span>
          <span className="text-xs font-black text-amber-900">
            {isLoading ? "—" : pastDueCount}
          </span>
        </div>
      )}

      {/* Closed count on page */}
      {closedCount > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-1.5 shadow-2xs">
          <SquareX className="h-4 w-4 text-slate-500 shrink-0" />
          <span className="text-xs text-slate-600 font-medium">Đã đóng:</span>
          <span className="text-xs font-black text-slate-800">
            {isLoading ? "—" : closedCount}
          </span>
        </div>
      )}
    </div>
  );
}
