import { useEffect, useRef } from 'react'
import { AlertTriangle, CalendarDays, Clock3, UserRound, X, XCircle } from 'lucide-react'
import { Button } from '@/components/ui'
import type { SessionDto } from '@/features/coordinator/sessions/types'
import { formatDate } from '@/shared/utils/date'

interface SessionCancelDialogProps {
  isOpen: boolean
  session: SessionDto | null
  onClose: () => void
  onConfirm: () => void
  isPending: boolean
}

export function SessionCancelDialog({
  isOpen,
  session,
  onClose,
  onConfirm,
  isPending,
}: SessionCancelDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const previouslyFocusedRef = useRef<HTMLElement | null>(null)
  const isPendingRef = useRef(isPending)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    isPendingRef.current = isPending
    onCloseRef.current = onClose
  }, [isPending, onClose])

  useEffect(() => {
    if (!isOpen) return

    previouslyFocusedRef.current = document.activeElement as HTMLElement | null
    closeButtonRef.current?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isPendingRef.current) {
        onCloseRef.current()
        return
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        )
        if (focusable.length === 0) return

        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      previouslyFocusedRef.current?.focus()
    }
  }, [isOpen])

  if (!isOpen || !session) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-session-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
    >
      {/* Click outside backdrop */}
      <div
        className="fixed inset-0"
        aria-hidden="true"
        onClick={() => {
          if (!isPending) onClose()
        }}
      />

      <div ref={dialogRef} className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <div>
              <h3 id="cancel-session-title" className="text-base font-black text-slate-900 sm:text-lg">
                Xác nhận hủy buổi học
              </h3>
              <p className="text-xs text-slate-500">Thao tác này sẽ chuyển buổi học sang trạng thái Đã hủy.</p>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            disabled={isPending}
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Session details recap */}
        <div className="my-4 rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 space-y-2 text-xs">
          <div className="font-bold text-slate-900 text-sm">{session.className}</div>
          <div className="flex items-center gap-1.5 text-slate-600">
            <UserRound className="h-3.5 w-3.5 text-sky-600 shrink-0" />
            <span>Mentor: {session.mentorName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-slate-600 pt-1">
            <span className="flex items-center gap-1">
              <CalendarDays className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              {formatDate(session.sessionDate, 'DD/MM/YYYY')}
            </span>
            <span className="flex items-center gap-1">
              <Clock3 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              {session.startTime.slice(0, 5)} – {session.endTime.slice(0, 5)}
            </span>
          </div>
        </div>

        <p className="text-xs leading-relaxed text-slate-600">
          Sau khi hủy, buổi học sẽ không thể chỉnh sửa hoặc khôi phục từ màn hình này.
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            Giữ lại buổi học
          </Button>
          <Button
            type="button"
            variant="danger"
            size="sm"
            isLoading={isPending}
            onClick={onConfirm}
            className="w-full sm:w-auto"
            leadingIcon={<XCircle className="h-4 w-4" />}
          >
            Xác nhận hủy buổi
          </Button>
        </div>
      </div>
    </div>
  )
}
