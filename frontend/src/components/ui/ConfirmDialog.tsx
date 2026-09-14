import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, CheckCircle2, HelpCircle, X } from 'lucide-react'
import { cn } from '@/shared/utils'
import Button from './Button'

export interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  description: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'danger' | 'warning' | 'primary'
  isPending?: boolean
  onConfirm: () => void
  onClose: () => void
}

const toneStyles = {
  danger: {
    icon: 'bg-red-50 text-red-600',
    button: 'danger' as const,
    Icon: AlertTriangle,
  },
  warning: {
    icon: 'bg-amber-50 text-amber-600',
    button: 'danger' as const,
    Icon: AlertTriangle,
  },
  primary: {
    icon: 'bg-sky-50 text-sky-600',
    button: 'primary' as const,
    Icon: HelpCircle,
  },
}

export default function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Quay lại',
  tone = 'danger',
  isPending = false,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDivElement>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const config = toneStyles[tone]

  useEffect(() => {
    if (!isOpen) return

    previousFocusRef.current = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isPending) onClose()
      if (event.key !== 'Tab' || !dialogRef.current) return

      const focusable = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
        ),
      )
      if (focusable.length === 0) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocusRef.current?.focus()
    }
  }, [isOpen, isPending, onClose])

  if (!isOpen) return null

  const Icon = config.Icon
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/55 p-3 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label="Đóng hộp thoại"
        className="absolute inset-0 cursor-default"
        onClick={() => {
          if (!isPending) onClose()
        }}
      />
      <div
        ref={dialogRef}
        className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
      >
        <div className="flex items-start gap-3">
          <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', config.icon)}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-black text-slate-900 sm:text-lg">
              {title}
            </h2>
            <div id={descriptionId} className="mt-1 text-sm leading-6 text-slate-600">
              {description}
            </div>
          </div>
          <button
            type="button"
            aria-label="Đóng"
            disabled={isPending}
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={onClose}
            className="w-full sm:w-auto"
          >
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={config.button}
            isLoading={isPending}
            onClick={onConfirm}
            className="w-full sm:w-auto"
            leadingIcon={tone === 'primary' ? <CheckCircle2 className="h-4 w-4" /> : undefined}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
