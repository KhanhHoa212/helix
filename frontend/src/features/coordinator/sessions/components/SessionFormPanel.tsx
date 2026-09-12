import { useEffect } from 'react'
import type { ReactNode, SelectHTMLAttributes } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { AlertCircle, CalendarPlus, Clock3, Info, Pencil, X } from 'lucide-react'
import { z } from 'zod'
import { Button, Input } from '@/components/ui'
import type { SessionDto, SessionOption } from '@/features/coordinator/sessions/types'

export const sessionSchema = z.object({
  classId: z.coerce.number().int().positive('Vui lòng chọn lớp học.'),
  mentorId: z.coerce.number().int().positive('Vui lòng chọn Mentor phụ trách.'),
  sessionDate: z.string().min(1, 'Vui lòng chọn ngày học.'),
  startTime: z.string().min(1, 'Vui lòng chọn giờ bắt đầu.'),
  endTime: z.string().min(1, 'Vui lòng chọn giờ kết thúc.'),
  meetingLink: z.string().trim().refine(
    (value) => !value || /^https:\/\//i.test(value),
    'Link phòng học phải bắt đầu bằng https://.',
  ),
  notes: z.string(),
}).refine((value) => !value.startTime || !value.endTime || value.endTime > value.startTime, {
  path: ['endTime'],
  message: 'Giờ kết thúc phải sau giờ bắt đầu.',
})

export type SessionFormValues = z.infer<typeof sessionSchema>

export const initialSessionForm: SessionFormValues = {
  classId: 0,
  mentorId: 0,
  sessionDate: '',
  startTime: '',
  endTime: '',
  meetingLink: '',
  notes: '',
}

function SelectField({
  id,
  label,
  error,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & {
  label: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5 text-left">
      <label htmlFor={id} className="block text-xs font-bold tracking-wide text-slate-700">
        {label}
      </label>
      <select
        id={id}
        aria-invalid={error ? true : undefined}
        className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 outline-none transition focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  )
}

interface SessionFormPanelProps {
  isOpen: boolean
  onClose: () => void
  editingSession: SessionDto | null
  classOptions: SessionOption[]
  mentorOptions: SessionOption[]
  isOptionsLoading: boolean
  isOptionsError: boolean
  onOptionsRetry: () => void
  onSubmit: (data: SessionFormValues) => void
  isSubmitting: boolean
}

export function SessionFormPanel({
  isOpen,
  onClose,
  editingSession,
  classOptions,
  mentorOptions,
  isOptionsLoading,
  isOptionsError,
  onOptionsRetry,
  onSubmit,
  isSubmitting,
}: SessionFormPanelProps) {
  const isEditing = Boolean(editingSession)

  const {
    register,
    handleSubmit,
    reset,
    setFocus,
    formState: { errors },
  } = useForm<SessionFormValues>({
    resolver: zodResolver(sessionSchema),
    defaultValues: initialSessionForm,
  })

  // Synchronize form values when panel opens or editing session changes
  useEffect(() => {
    if (!isOpen) return
    if (editingSession) {
      reset({
        classId: editingSession.classId,
        mentorId: editingSession.mentorId,
        sessionDate: editingSession.sessionDate,
        startTime: editingSession.startTime.slice(0, 5),
        endTime: editingSession.endTime.slice(0, 5),
        meetingLink: editingSession.meetingLink ?? '',
        notes: editingSession.notes ?? '',
      })
    } else {
      reset(initialSessionForm)
    }
    requestAnimationFrame(() => setFocus(editingSession ? 'mentorId' : 'classId'))
  }, [isOpen, editingSession, reset, setFocus])

  if (!isOpen) return null

  const hasClasses = classOptions.length > 0
  const hasMentors = mentorOptions.length > 0
  const formDisabled = isOptionsLoading || isOptionsError || !hasClasses || !hasMentors

  return (
    <section
      id="session-form-dropdown-panel"
      className="overflow-hidden rounded-2xl border border-orange-200/90 bg-white shadow-sm transition-all duration-200"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-orange-100 bg-slate-50/90 px-5 py-3.5 sm:px-6">
        <div className="min-w-0 pr-3">
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-orange-500 text-white shadow-sm">
              {isEditing ? <Pencil className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
            </div>
            <h2 className="truncate text-base font-black text-slate-900">
              {isEditing ? `Điều chỉnh buổi học · ${editingSession?.className}` : 'Xếp buổi học mới'}
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {isEditing
              ? 'Lớp học được cố định. Bạn có thể thay đổi Mentor, ngày giờ và link phòng học.'
              : 'Chọn độc lập Lớp học và Mentor phụ trách. Các trường (*) là bắt buộc.'}
          </p>
        </div>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
          aria-label="Đóng biểu mẫu"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition-colors disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Alert States if any */}
      {isOptionsError && (
        <div
          role="alert"
          className="m-4 sm:m-5 flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
            Không tải được danh sách lớp học hoặc Mentor.
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onOptionsRetry} className="text-xs h-8">
            Thử lại
          </Button>
        </div>
      )}

      {!isOptionsLoading && !isOptionsError && (!hasClasses || !hasMentors) && (
        <div
          role="status"
          className="m-4 sm:m-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900"
        >
          <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            {!hasClasses && <p>Chưa có lớp học khả dụng trong Program bạn điều phối.</p>}
            {!hasMentors && <p>Chưa có tài khoản Mentor đang hoạt động.</p>}
            <p className="mt-1 font-semibold">Cần có đủ Lớp học và Mentor trước khi xếp lịch.</p>
          </div>
        </div>
      )}

      {/* Form: Bố cục 2 cột giống bản chuẩn ban đầu nhưng gọn gàng và tinh tế hơn */}
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid gap-4 p-5 sm:p-6 md:grid-cols-2">
        {/* Col 1: Lớp học */}
        <SelectField
          id="panel-class"
          label="Lớp học *"
          disabled={isEditing || formDisabled}
          error={errors.classId?.message}
          {...register('classId')}
        >
          <option value="">{isOptionsLoading ? 'Đang tải lớp học…' : '— Chọn một lớp học —'}</option>
          {classOptions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>

        {/* Col 2: Mentor phụ trách */}
        <SelectField
          id="panel-mentor"
          label="Mentor phụ trách *"
          disabled={formDisabled}
          error={errors.mentorId?.message}
          {...register('mentorId')}
        >
          <option value="">{isOptionsLoading ? 'Đang tải Mentor…' : '— Chọn một Mentor —'}</option>
          {mentorOptions.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </SelectField>

        {/* Col 1: Ngày học */}
        <Input
          id="panel-date"
          label="Ngày học *"
          type="date"
          disabled={formDisabled}
          error={errors.sessionDate?.message}
          {...register('sessionDate')}
        />

        {/* Col 2: Giờ học (Bắt đầu & Kết thúc) */}
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          <Input
            id="panel-start"
            label="Bắt đầu *"
            type="time"
            disabled={formDisabled}
            error={errors.startTime?.message}
            leadingIcon={<Clock3 className="h-4 w-4" />}
            {...register('startTime')}
          />
          <Input
            id="panel-end"
            label="Kết thúc *"
            type="time"
            disabled={formDisabled}
            error={errors.endTime?.message}
            leadingIcon={<Clock3 className="h-4 w-4" />}
            {...register('endTime')}
          />
        </div>

        {/* Col 1: Link phòng học */}
        <Input
          id="panel-link"
          label="Link phòng học trực tuyến"
          type="url"
          placeholder="https://meet.google.com/…"
          disabled={formDisabled}
          error={errors.meetingLink?.message}
          hint="Hỗ trợ Google Meet, Zoom, MS Teams. Có thể bổ sung sau."
          {...register('meetingLink')}
        />

        {/* Col 2: Ghi chú chuẩn bị */}
        <Input
          id="panel-notes"
          label="Ghi chú chuẩn bị"
          placeholder="Nội dung cần chuẩn bị cho buổi học"
          disabled={formDisabled || isEditing}
          error={errors.notes?.message}
          hint={isEditing ? 'Ghi chú ban đầu được giữ nguyên.' : undefined}
          {...register('notes')}
        />

        {/* Action Row */}
        <div className="flex flex-col-reverse gap-2.5 border-t border-slate-100 pt-4 md:col-span-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Hủy thao tác
          </Button>

          <button
            type="submit"
            disabled={formDisabled || isSubmitting}
            className="inline-flex items-center justify-center font-bold rounded-xl transition-all focus:outline-none focus:ring-2 focus:ring-orange-500/30 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer text-sm px-6 py-2.5 gap-2 bg-gradient-to-r from-orange-500 to-amber-600 hover:from-orange-600 hover:to-amber-700 text-white shadow-md shadow-orange-500/20 active:translate-y-px"
          >
            {isEditing ? <Pencil className="h-4 w-4" /> : <CalendarPlus className="h-4 w-4" />}
            <span>
              {isSubmitting ? 'Đang lưu…' : isEditing ? 'Lưu thay đổi lịch học' : 'Xác nhận xếp lịch'}
            </span>
          </button>
        </div>
      </form>
    </section>
  )
}
