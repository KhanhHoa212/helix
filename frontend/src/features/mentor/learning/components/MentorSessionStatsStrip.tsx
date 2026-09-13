import { CalendarDays, CheckCircle2, Clock3, XCircle } from "lucide-react";
import type { SessionDto } from "@/features/mentor/learning/types";

interface MentorSessionStatsStripProps {
  totalCount: number;
  items: SessionDto[];
  isLoading?: boolean;
}

export function MentorSessionStatsStrip({
  totalCount,
  items,
  isLoading,
}: MentorSessionStatsStripProps) {
  const upcomingCount = items.filter((item) => item.status === "Upcoming").length;
  const completedCount = items.filter((item) => item.status === "Done").length;
  const cancelledCount = items.filter((item) => item.status === "Cancelled").length;

  return (
    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
      {/* Total count */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-white px-3 py-1.5 shadow-2xs">
        <CalendarDays className="h-4 w-4 text-emerald-600 shrink-0" />
        <span className="text-xs text-slate-500 font-medium">Tổng số:</span>
        <span className="text-xs font-black text-slate-900">
          {isLoading ? "—" : totalCount}
        </span>
      </div>

      {/* Upcoming on page */}
      <div className="flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-1.5 shadow-2xs">
        <Clock3 className="h-4 w-4 text-sky-600 shrink-0" />
        <span className="text-xs text-sky-700 font-medium">Sắp diễn ra (trang này):</span>
        <span className="text-xs font-black text-sky-900">
          {isLoading ? "—" : upcomingCount}
        </span>
      </div>

      {/* Completed on page */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 shadow-2xs">
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
        <span className="text-xs text-emerald-700 font-medium">Đã hoàn thành (trang này):</span>
        <span className="text-xs font-black text-emerald-900">
          {isLoading ? "—" : completedCount}
        </span>
      </div>

      {/* Cancelled on page */}
      {cancelledCount > 0 && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-1.5 shadow-2xs">
          <XCircle className="h-4 w-4 text-slate-500 shrink-0" />
          <span className="text-xs text-slate-600 font-medium">Đã hủy (trang này):</span>
          <span className="text-xs font-black text-slate-800">
            {isLoading ? "—" : cancelledCount}
          </span>
        </div>
      )}
    </div>
  );
}
