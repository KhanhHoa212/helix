import { CalendarDays, CheckCircle2, Clock3, XCircle } from 'lucide-react'
import type { SessionDto } from '@/features/coordinator/sessions/types'

interface SessionStatsRibbonProps {
  sessions: SessionDto[]
  totalCount?: number
  isLoading?: boolean
}

export function SessionStatsRibbon({ sessions, totalCount = 0, isLoading }: SessionStatsRibbonProps) {
  const upcomingCount = sessions.filter((s) => s.status === 'Upcoming').length
  const completedCount = sessions.filter((s) => s.status === 'Done').length
  const cancelledCount = sessions.filter((s) => s.status === 'Cancelled').length

  return (
    <div
      className="flex flex-wrap items-center gap-2 sm:gap-3"
      aria-label="Thống kê danh sách buổi học"
    >
      {/* Total */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-1.5 shadow-sm">
        <CalendarDays className="h-4 w-4 text-orange-500 shrink-0" />
        <span className="text-xs text-slate-500 font-medium">Kết quả:</span>
        <span className="text-xs font-black text-slate-900">{isLoading ? '—' : totalCount}</span>
      </div>

      {/* Upcoming */}
      <div className="flex items-center gap-2 rounded-xl border border-sky-200/80 bg-sky-50/70 px-3 py-1.5 shadow-sm">
        <Clock3 className="h-4 w-4 text-sky-600 shrink-0" />
        <span className="text-xs text-sky-700 font-medium">Trang này · Sắp diễn ra:</span>
        <span className="text-xs font-black text-sky-900">{isLoading ? '—' : upcomingCount}</span>
      </div>

      {/* Completed */}
      <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 shadow-sm">
        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
        <span className="text-xs text-emerald-700 font-medium">Trang này · Hoàn thành:</span>
        <span className="text-xs font-black text-emerald-900">{isLoading ? '—' : completedCount}</span>
      </div>

      {/* Cancelled */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100/80 px-3 py-1.5 shadow-sm">
        <XCircle className="h-4 w-4 text-slate-500 shrink-0" />
        <span className="text-xs text-slate-600 font-medium">Trang này · Đã hủy:</span>
        <span className="text-xs font-black text-slate-800">{isLoading ? '—' : cancelledCount}</span>
      </div>
    </div>
  )
}
