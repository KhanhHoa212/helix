import { CalendarDays, Clock3, Video } from "lucide-react";
import type { SessionDto } from "@/features/mentor/learning/types";
import { formatDate } from "@/shared/utils/date";
import { getSessionStatusConfig } from "./sessionStatus";

interface MentorSessionListCardProps {
  session: SessionDto;
  isSelected: boolean;
  onSelect: (session: SessionDto) => void;
}

export function MentorSessionListCard({
  session,
  isSelected,
  onSelect,
}: MentorSessionListCardProps) {
  const statusConfig = getSessionStatusConfig(session?.status);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(session)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(session);
        }
      }}
      className={`group relative flex cursor-pointer flex-col justify-between rounded-xl border p-3 transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
        isSelected
          ? "border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-500/20 shadow-xs"
          : "border-slate-200/90 bg-white hover:border-emerald-300 hover:bg-slate-50/60 shadow-2xs"
      }`}
    >
      <div className="space-y-1.5">
        {/* Header: Class Name + Status Badge */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="min-w-0 truncate text-xs font-black tracking-tight text-slate-900 sm:text-sm" title={session.className}>
            {session.className}
          </h3>
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${statusConfig.badgeClass}`}
          >
            {statusConfig.icon}
            <span>{statusConfig.label}</span>
          </span>
        </div>

        {/* Date & Time */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="flex items-center gap-1 font-semibold text-slate-700">
            <CalendarDays className="h-3 w-3 text-emerald-600 shrink-0" />
            {formatDate(session.sessionDate, "DD/MM/YYYY")}
          </span>
          <span className="flex items-center gap-1 text-slate-600">
            <Clock3 className="h-3 w-3 text-slate-400 shrink-0" />
            {session.startTime.slice(0, 5)} – {session.endTime.slice(0, 5)}
          </span>
        </div>
      </div>

      {/* Footer info: Meeting link indicator or notes */}
      <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[11px]">
        {session.meetingLink ? (
          <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
            <Video className="h-3 w-3" />
            Đã có link phòng
          </span>
        ) : (
          <span className="text-slate-400 italic">Chưa có link vào lớp</span>
        )}

        {isSelected ? (
          <span className="font-bold text-emerald-700 text-[11px]">Đang mở ▸</span>
        ) : (
          <span className="text-slate-400 group-hover:text-emerald-600 transition-colors">
            Chi tiết →
          </span>
        )}
      </div>
    </div>
  );
}
