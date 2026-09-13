import { Clock, Video, Download, FileText, Sparkles, ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui'
import { AttendanceStatusBadge } from './AttendanceStatusBadge'
import type { StudentSession } from '../types/student'

interface UpcomingSessionCardProps {
  session: StudentSession
  featured?: boolean
  onOpenAssignment?: (assignmentId: string) => void
}

export function UpcomingSessionCard({
  session,
  featured = false,
  onOpenAssignment,
}: UpcomingSessionCardProps) {
  // Format readable time
  const formatDateTime = (dateStr: string) => {
    try {
      const date = new Date(dateStr)
      return {
        time: date.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
        date: date.toLocaleDateString('vi-VN', {
          weekday: 'long',
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        }),
      }
    } catch {
      return { time: '19:30', date: dateStr }
    }
  }

  const { time, date } = formatDateTime(session.scheduledAt)

  return (
    <div
      className={`rounded-3xl border transition-all p-5 sm:p-6 text-left ${
        featured
          ? 'bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-white border-orange-200/90 shadow-sm'
          : 'bg-white border-slate-200/80 hover:border-slate-300'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
          <span className="w-8 h-8 rounded-xl bg-orange-100 text-orange-700 font-black text-xs flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
            #{session.sessionNumber}
          </span>
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-600 block truncate">
              {session.courseTitle}
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-semibold mt-0.5">
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                <span>{time}</span>
              </span>
              <span>·</span>
              <span>{date} ({session.durationMinutes} phút)</span>
            </div>
          </div>
        </div>

        {/* Status / Attendance */}
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          {session.attendanceStatus && (
            <AttendanceStatusBadge status={session.attendanceStatus} />
          )}
          <span
            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border shrink-0 ${
              session.status === 'Live'
                ? 'bg-red-50 text-red-600 border-red-200 animate-pulse'
                : session.status === 'Completed'
                ? 'bg-slate-100 text-slate-600 border-slate-200'
                : session.status === 'Cancelled'
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-amber-50 text-amber-700 border-amber-200'
            }`}
          >
            {session.status === 'Live'
              ? 'Đang diễn ra'
              : session.status === 'Completed'
              ? 'Đã kết thúc'
              : session.status === 'Cancelled'
              ? 'Đã hủy'
              : 'Sắp diễn ra'}
          </span>
        </div>
      </div>

      {/* Title & Notes */}
      <div className="py-3.5 space-y-2">
        <h4 className="font-bold text-base text-slate-900 leading-snug">
          {session.title}
        </h4>
        <p className="text-xs text-slate-500">
          Giảng viên phụ trách: <strong className="text-slate-700 font-bold">{session.mentorName}</strong>
        </p>
        {session.notes && (
          <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/60 text-xs text-amber-900 leading-relaxed flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>{session.notes}</span>
          </div>
        )}
      </div>

      {/* Materials list */}
      {session.materials.length > 0 && (
        <div className="pt-2 pb-3 space-y-2">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 block">
            Tài liệu buổi học ({session.materials.length}):
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {session.materials.map((mat) => (
              <a
                key={mat.id}
                href={mat.downloadUrl}
                className="p-2.5 rounded-xl border border-slate-200/80 hover:border-orange-300 hover:bg-orange-50/40 transition-colors flex items-center justify-between text-xs text-slate-700 group"
              >
                <div className="flex items-center gap-2 truncate">
                  <FileText className="w-4 h-4 text-orange-500 shrink-0" />
                  <span className="truncate font-medium group-hover:text-orange-600">
                    {mat.title}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-slate-400 ml-2">
                  <span>{mat.sizeText}</span>
                  <Download className="w-3.5 h-3.5 text-slate-400 group-hover:text-orange-500" />
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Attached Homework Assignment (Connecting Learning Loop) */}
      {session.assignmentTitle && (
        <div className="pt-1 pb-3">
          <div className="p-3.5 rounded-2xl bg-amber-50/80 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded-md">
                  Bài tập sau buổi học
                </span>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    session.assignmentStatus === 'Graded'
                      ? 'bg-emerald-100 text-emerald-800'
                      : session.assignmentStatus === 'Submitted'
                      ? 'bg-sky-100 text-sky-800'
                      : 'bg-orange-100 text-orange-800'
                  }`}
                >
                  {session.assignmentStatus === 'Graded'
                    ? 'Đã chấm'
                    : session.assignmentStatus === 'Submitted'
                    ? 'Đã nộp'
                    : 'Cần làm'}
                </span>
              </div>
              <p className="font-bold text-slate-900 truncate">
                {session.assignmentTitle}
              </p>
            </div>

            {onOpenAssignment && session.assignmentId && (
              <button
                type="button"
                onClick={() => onOpenAssignment(session.assignmentId!)}
                className="w-full sm:w-auto px-3.5 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shrink-0 flex items-center justify-center gap-1.5 shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>
                  {session.assignmentStatus === 'Graded'
                    ? 'Xem điểm & Lời phê'
                    : session.assignmentStatus === 'Submitted'
                    ? 'Xem bài đã nộp'
                    : 'Làm bài tập ngay'}
                </span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Direct Google Meet / Classroom Join Button */}
      {session.status !== 'Completed' && session.status !== 'Cancelled' && session.meetingUrl && (
        <div className="pt-1 flex items-center gap-3">
          <a
            href={session.meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1"
          >
            <Button
              variant="primary"
              className="w-full min-h-[44px] text-xs font-bold py-2.5 flex items-center justify-center gap-2 shadow-xs cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>Vào phòng học trực tuyến</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </Button>
          </a>
        </div>
      )}
    </div>
  )
}
