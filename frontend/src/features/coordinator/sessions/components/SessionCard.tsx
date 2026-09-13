import { useState } from 'react'
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  FileText,
  Link2Off,
  Pencil,
  UserRound,
  Video,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { SessionDto } from '@/features/coordinator/sessions/types'
import { formatDate } from '@/shared/utils/date'

interface SessionCardProps {
  session: SessionDto
  onEdit: (session: SessionDto) => void
  onCancel: (session: SessionDto) => void
  isCancelling?: boolean
  isHighlighted?: boolean
}

function calculateDuration(start: string, end: string): string | null {
  if (!start || !end) return null
  const [startH, startM] = start.split(':').map(Number)
  const [endH, endM] = end.split(':').map(Number)
  if (isNaN(startH) || isNaN(startM) || isNaN(endH) || isNaN(endM)) return null
  const diffMinutes = endH * 60 + endM - (startH * 60 + startM)
  if (diffMinutes <= 0) return null
  const hours = Math.floor(diffMinutes / 60)
  const mins = diffMinutes % 60
  if (hours > 0 && mins > 0) return `${hours}h ${mins}p`
  if (hours > 0) return `${hours}h`
  return `${mins}p`
}

export function SessionCard({
  session,
  onEdit,
  onCancel,
  isCancelling = false,
  isHighlighted = false,
}: SessionCardProps) {
  const [copied, setCopied] = useState(false)
  const duration = calculateDuration(session.startTime, session.endTime)

  const handleCopyLink = async () => {
    if (!session.meetingLink) return
    try {
      await navigator.clipboard.writeText(session.meetingLink)
      setCopied(true)
      toast.success('Đã sao chép link phòng học')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Không thể sao chép liên kết')
    }
  }

  const statusConfig = {
    Upcoming: {
      label: 'Sắp diễn ra',
      badgeClass: 'bg-sky-50 text-sky-700 border-sky-200',
      icon: <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />,
    },
    Done: {
      label: 'Đã hoàn thành',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: <CheckCircle2 className="h-3 w-3" />,
    },
    Cancelled: {
      label: 'Đã hủy',
      badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
      icon: <XCircle className="h-3 w-3" />,
    },
  }[session.status]

  return (
    <article
      id={`session-card-${session.id}`}
      className={`group flex flex-col justify-between rounded-xl border bg-white p-3.5 shadow-sm transition-all duration-200 hover:border-orange-300 hover:shadow-md ${
        isHighlighted
          ? 'border-orange-400 bg-orange-50/40 ring-2 ring-orange-400/80'
          : 'border-slate-200/90'
      }`}
    >
      <div className="space-y-2.5">
        {/* Header: Class Name + Status Badge */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-black tracking-tight text-slate-900" title={session.className}>
              {session.className}
            </h3>
            <div className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-slate-600">
              <UserRound className="h-3 w-3 shrink-0 text-orange-500" />
              <span className="truncate">{session.mentorName}</span>
            </div>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${statusConfig.badgeClass}`}
          >
            {statusConfig.icon}
            <span>{statusConfig.label}</span>
          </span>
        </div>

        {/* Date & Time Grid (Compact) */}
        <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2.5 text-xs border border-slate-100">
          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
              <CalendarDays className="h-3 w-3 text-orange-500" />
              Ngày học
            </span>
            <p className="font-bold text-slate-800 text-xs">
              {formatDate(session.sessionDate, 'DD/MM/YYYY')}
            </p>
          </div>

          <div className="space-y-0.5">
            <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
              <Clock3 className="h-3 w-3 text-slate-400" />
              Giờ học {duration ? `(${duration})` : ''}
            </span>
            <p className="font-bold text-slate-800 text-xs">
              {session.startTime.slice(0, 5)} – {session.endTime.slice(0, 5)}
            </p>
          </div>
        </div>

        {/* Meeting Link Section */}
        {session.meetingLink ? (
          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-sky-100 bg-sky-50/50 px-2.5 py-1.5 text-xs">
            <div className="flex min-w-0 items-center gap-1.5">
              <Video className="h-3.5 w-3.5 shrink-0 text-sky-600" />
              <a
                href={session.meetingLink}
                target="_blank"
                rel="noreferrer"
                className="truncate font-semibold text-sky-700 hover:text-sky-900 hover:underline inline-flex items-center gap-1 text-xs"
                title={session.meetingLink}
              >
                <span>Vào phòng học</span>
                <ExternalLink className="h-2.5 w-2.5 shrink-0" />
              </a>
            </div>

            <button
              type="button"
              onClick={handleCopyLink}
              title="Sao chép link phòng học"
              aria-label={`Sao chép link phòng học của ${session.className}`}
              className="inline-flex shrink-0 items-center gap-1 rounded border border-sky-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-sky-700 hover:bg-sky-100/60 active:scale-95 transition-all"
            >
              {copied ? (
                <>
                  <Check className="h-2.5 w-2.5 text-emerald-600" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-2.5 w-2.5" />
                  <span>Sao chép</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 rounded-lg border border-dashed border-slate-200 bg-slate-50/50 px-2.5 py-1.5 text-[11px] text-slate-400">
            <Link2Off className="h-3 w-3 shrink-0" />
            <span className="truncate">Chưa cập nhật link phòng học</span>
          </div>
        )}

        {/* Notes (if any) */}
        {session.notes && (
          <div className="flex items-start gap-1 text-[11px] text-slate-500 bg-slate-50/60 px-2 py-1.5 rounded border border-slate-100">
            <FileText className="h-3 w-3 shrink-0 mt-0.5 text-slate-400" />
            <p className="line-clamp-1 italic">{session.notes}</p>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5">
        <span className="text-[10px] text-slate-400">Lịch HELIX</span>

        {session.status === 'Upcoming' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEdit(session)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 hover:bg-orange-50/50 transition-colors"
            >
              <Pencil className="h-3 w-3 text-slate-400" />
              <span>Sửa</span>
            </button>

            <button
              type="button"
              disabled={isCancelling}
              onClick={() => onCancel(session)}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
            >
              <XCircle className="h-3 w-3 text-red-500" />
              <span>Hủy</span>
            </button>
          </div>
        ) : (
          <span className="text-[11px] font-medium text-slate-400 italic">
            {session.status === 'Done' ? 'Đã kết thúc' : 'Đã bị hủy'}
          </span>
        )}
      </div>
    </article>
  )
}
