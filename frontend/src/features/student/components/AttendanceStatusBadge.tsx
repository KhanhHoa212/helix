import { CheckCircle2, Clock, AlertCircle, XCircle } from 'lucide-react'
import type { AttendanceStatus } from '../types/student'

interface AttendanceStatusBadgeProps {
  status?: AttendanceStatus
  className?: string
}

export function AttendanceStatusBadge({ status, className = '' }: AttendanceStatusBadgeProps) {
  if (!status) return null

  switch (status) {
    case 'Present':
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 ${className}`}
        >
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          <span>Có mặt</span>
        </span>
      )
    case 'Late':
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200 ${className}`}
        >
          <Clock className="w-3.5 h-3.5 text-amber-600" />
          <span>Đi muộn</span>
        </span>
      )
    case 'Excused':
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-sky-50 text-sky-700 border border-sky-200 ${className}`}
        >
          <AlertCircle className="w-3.5 h-3.5 text-sky-600" />
          <span>Nghỉ có phép</span>
        </span>
      )
    case 'Absent':
      return (
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 ${className}`}
        >
          <XCircle className="w-3.5 h-3.5 text-rose-600" />
          <span>Vắng mặt</span>
        </span>
      )
  }
}
