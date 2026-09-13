import { useState } from 'react'
import {
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Copy,
  ExternalLink,
  Link2Off,
  Pencil,
  Video,
  XCircle,
} from 'lucide-react'
import { toast } from 'sonner'
import type { SessionDto } from '@/features/coordinator/sessions/types'
import { formatDate } from '@/shared/utils/date'

interface SessionTableViewProps {
  sessions: SessionDto[]
  onEdit: (session: SessionDto) => void
  onCancel: (session: SessionDto) => void
  cancellingId?: number | null
  highlightedId?: number | null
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

export function SessionTableView({
  sessions,
  onEdit,
  onCancel,
  cancellingId,
  highlightedId,
}: SessionTableViewProps) {
  const [copiedId, setCopiedId] = useState<number | null>(null)

  const handleCopy = async (id: number, link: string) => {
    try {
      await navigator.clipboard.writeText(link)
      setCopiedId(id)
      toast.success('Đã sao chép link phòng học')
      setTimeout(() => setCopiedId(null), 2000)
    } catch {
      toast.error('Không thể sao chép liên kết')
    }
  }

  const getStatusBadge = (status: SessionDto['status']) => {
    switch (status) {
      case 'Upcoming':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700 whitespace-nowrap">
            <span className="h-1.5 w-1.5 rounded-full bg-sky-500 animate-pulse" />
            Sắp diễn ra
          </span>
        )
      case 'Done':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 whitespace-nowrap">
            <CheckCircle2 className="h-3 w-3" />
            Đã hoàn thành
          </span>
        )
      case 'Cancelled':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600 whitespace-nowrap">
            <XCircle className="h-3 w-3" />
            Đã hủy
          </span>
        )
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-slate-600">
          <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3 sm:px-5">
                Lớp học
              </th>
              <th scope="col" className="px-4 py-3 sm:px-5">
                Mentor phụ trách
              </th>
              <th scope="col" className="px-4 py-3 sm:px-5">
                Lịch học & Thời gian
              </th>
              <th scope="col" className="px-4 py-3 sm:px-5">
                Phòng học trực tuyến
              </th>
              <th scope="col" className="px-4 py-3 sm:px-5">
                Trạng thái
              </th>
              <th scope="col" className="px-4 py-3 text-right sm:px-5">
                Thao tác
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sessions.map((session) => {
              const isHighlighted = highlightedId === session.id
              const duration = calculateDuration(session.startTime, session.endTime)

              return (
                <tr
                  key={session.id}
                  id={`session-row-${session.id}`}
                  className={`transition-colors hover:bg-slate-50/80 ${
                    isHighlighted
                      ? 'bg-orange-50/70 ring-2 ring-inset ring-orange-400/80'
                      : ''
                  }`}
                >
                  {/* Class */}
                  <td className="px-4 py-3 sm:px-5">
                    <span className="font-black text-slate-900 text-sm max-w-[240px] truncate block" title={session.className}>
                      {session.className}
                    </span>
                    {session.notes && (
                      <p className="mt-0.5 text-[11px] text-slate-400 truncate max-w-[260px] italic">
                        {session.notes}
                      </p>
                    )}
                  </td>

                  {/* Mentor */}
                  <td className="px-4 py-3 sm:px-5">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700 whitespace-nowrap">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-700 text-[10px] font-bold">
                        {session.mentorName.charAt(0)}
                      </div>
                      <span className="truncate max-w-[150px]">{session.mentorName}</span>
                    </div>
                  </td>

                  {/* Schedule */}
                  <td className="px-4 py-3 sm:px-5 whitespace-nowrap">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900">
                      <CalendarDays className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                      <span>{formatDate(session.sessionDate, 'DD/MM/YYYY')}</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px] text-slate-500 mt-0.5">
                      <Clock3 className="h-3 w-3 text-slate-400 shrink-0" />
                      <span>
                        {session.startTime.slice(0, 5)} – {session.endTime.slice(0, 5)}
                      </span>
                      {duration && (
                        <span className="rounded bg-slate-100 px-1 text-[10px] text-slate-600 font-medium">
                          {duration}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Meeting Link */}
                  <td className="px-4 py-3 sm:px-5">
                    {session.meetingLink ? (
                      <div className="flex items-center gap-1.5">
                        <a
                          href={session.meetingLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700 hover:bg-sky-100 transition-colors whitespace-nowrap"
                        >
                          <Video className="h-3.5 w-3.5 text-sky-600" />
                          <span>Vào phòng</span>
                          <ExternalLink className="h-3 w-3 text-sky-500" />
                        </a>

                        <button
                          type="button"
                          onClick={() => handleCopy(session.id, session.meetingLink!)}
                          title="Sao chép link phòng học"
                          aria-label={`Sao chép link phòng học của ${session.className}`}
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors"
                        >
                          {copiedId === session.id ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 text-[11px] text-slate-400 italic whitespace-nowrap">
                        <Link2Off className="h-3 w-3" />
                        <span>Chưa cập nhật link</span>
                      </div>
                    )}
                  </td>

                  {/* Status */}
                  <td className="px-4 py-3 sm:px-5">{getStatusBadge(session.status)}</td>

                  {/* Actions */}
                  <td className="px-4 py-3 text-right sm:px-5 whitespace-nowrap">
                    {session.status === 'Upcoming' ? (
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <button
                          type="button"
                          onClick={() => onEdit(session)}
                          title="Chỉnh sửa buổi học"
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-orange-300 hover:text-orange-700 hover:bg-orange-50/50 transition-colors"
                        >
                          <Pencil className="h-3 w-3 text-slate-500" />
                          <span>Sửa</span>
                        </button>

                        <button
                          type="button"
                          disabled={cancellingId === session.id}
                          onClick={() => onCancel(session)}
                          title="Hủy buổi học"
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors disabled:opacity-50"
                        >
                          <XCircle className="h-3 w-3 text-red-500" />
                          <span>Hủy</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 italic">
                        {session.status === 'Done' ? 'Đã kết thúc' : 'Đã hủy'}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
