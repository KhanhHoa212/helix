import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ClipboardList, Clock, Play, RotateCcw, AlertCircle, FileQuestion } from 'lucide-react'
import { Button, Card, ConfirmDialog } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import type { ActiveAssessment } from '../types'

const PURPOSE_LABEL: Record<string, string> = {
  Placement: 'Kiểm tra đầu vào',
  ClassTest: 'Kiểm tra lớp học',
  Practice: 'Luyện tập',
}

const FINAL_ATTEMPT_STATUSES = new Set(['Graded', 'Submitted', 'Expired'])

export function PlacementIntroPage() {
  const navigate = useNavigate()
  const [selected, setSelected] = useState<ActiveAssessment | null>(null)
  const [startConfirmOpen, setStartConfirmOpen] = useState(false)

  const selectedIsCompleted = selected?.studentAttemptStatus
    ? FINAL_ATTEMPT_STATUSES.has(selected.studentAttemptStatus)
    : false
  const selectedIsInProgress = selected?.studentAttemptStatus === 'InProgress'

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['placement', 'active'],
    queryFn: placementApi.getActive,
    // Placement has its own fixed-question flow. Class tests are shown from
    // the class area once that student experience is implemented.
    select: (items) => items.filter((a) => a.purpose === 'Placement'),
  })

  const startMutation = useMutation({
    mutationFn: (assessmentId: number) => placementApi.startAttempt(assessmentId),
    onSuccess: (result, assessmentId) => {
      setStartConfirmOpen(false)
      sessionStorage.setItem(`placement-expires-${result.attemptId}`, result.expiresAt)
      navigate(`/student/placement/take/${result.attemptId}`, {
        state: { assessmentId, expiresAt: result.expiresAt },
      })
    },
    onError: (error: unknown) => {
      setStartConfirmOpen(false)
      toast.error(getApiErrorMessage(error, 'Không thể bắt đầu bài làm.'))
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="h-28 bg-slate-200 rounded-3xl animate-pulse" />
        <div className="h-40 bg-slate-200 rounded-3xl animate-pulse" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">Không tải được danh sách bài kiểm tra</p>
        <Button variant="outline" onClick={() => refetch()}>
          <RotateCcw className="w-4 h-4" /> Thử lại
        </Button>
      </div>
    )
  }

  if (!data || data.length === 0) {
    return (
      <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center space-y-3">
        <FileQuestion className="w-12 h-12 text-slate-300 mx-auto" />
        <h1 className="text-xl font-bold text-slate-900">Chưa có bài kiểm tra nào</h1>
        <p className="text-sm text-slate-500">
          Khi Coordinator giao bài kiểm tra đầu vào, đề sẽ xuất hiện tại đây.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600 block">
          Kiểm tra năng lực
        </span>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight flex items-center gap-2.5">
          <ClipboardList className="w-7 h-7 text-sky-600" /> Bài kiểm tra của tôi
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Chọn một đề để xem hướng dẫn và bắt đầu làm bài.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {data.map((item) => (
          <Card
            key={item.id}
            role="button"
            tabIndex={0}
            aria-pressed={selected?.id === item.id}
            className={`p-5 cursor-pointer transition-all ${
              selected?.id === item.id
                ? 'ring-2 ring-sky-500 border-sky-300'
                : 'hover:border-slate-300'
            }`}
            onClick={() => setSelected(item)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                setSelected(item)
              }
            }}
          >
            <span className="inline-block text-[11px] font-bold uppercase tracking-wide text-sky-700 bg-sky-50 border border-sky-200 rounded-full px-2.5 py-0.5">
              {PURPOSE_LABEL[item.purpose] ?? item.purpose}
            </span>
            <h2 className="mt-2 font-bold text-slate-900">{item.title}</h2>
            <div className="mt-2 flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <FileQuestion className="w-3.5 h-3.5" /> {item.questionCount} câu
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {item.timeLimitMinutes} phút
              </span>
              <span>{item.maxAttempts === 1 ? '1 lượt duy nhất' : `${item.maxAttempts} lượt`}</span>
            </div>
            {item.studentAttemptStatus && FINAL_ATTEMPT_STATUSES.has(item.studentAttemptStatus) && (
              <p className="mt-3 text-xs font-semibold text-emerald-700">Đã hoàn thành</p>
            )}
            {item.studentAttemptStatus === 'InProgress' && (
              <p className="mt-3 text-xs font-semibold text-amber-700">Đang làm dở</p>
            )}
          </Card>
        ))}
      </div>

      {selected && (
        <Card className="p-6 space-y-4 border-sky-200 bg-sky-50/50">
          <h2 className="font-bold text-slate-900">Hướng dẫn làm bài: {selected.title}</h2>
          <ul className="text-sm text-slate-600 space-y-1.5 list-disc list-inside">
            <li>Bài gồm {selected.questionCount} câu trắc nghiệm, hiển thị 5 câu mỗi trang, làm trong {selected.timeLimitMinutes} phút.</li>
            <li>Bài làm tự động lưu nháp sau mỗi lựa chọn.</li>
            {selectedIsCompleted ? (
              <li className="font-semibold text-emerald-700">Bạn đã hoàn thành đề này.</li>
            ) : selected.maxAttempts === 1 && (
              <li className="font-semibold text-amber-700">
                Chỉ được làm 1 lần duy nhất — bấm Nộp bài là chốt kết quả.
              </li>
            )}
          </ul>
          {selectedIsCompleted && selected.studentAttemptId ? (
            <Link to={`/student/placement/attempt/${selected.studentAttemptId}/result`}>
              <Button size="lg">Xem kết quả</Button>
            </Link>
          ) : (
            <Button
              size="lg"
              isLoading={startMutation.isPending}
              leadingIcon={<Play className="w-4 h-4" />}
              onClick={() => setStartConfirmOpen(true)}
            >
              {selectedIsInProgress ? 'Tiếp tục làm bài' : 'Bắt đầu làm bài'}
            </Button>
          )}
        </Card>
      )}

      <ConfirmDialog
        isOpen={startConfirmOpen && selected !== null}
        title="Bắt đầu Placement Test?"
        description={
          <span>
            Sau khi bắt đầu, đồng hồ sẽ chạy trong <strong>{selected?.timeLimitMinutes} phút</strong>.
            {selected?.maxAttempts === 1
              ? ' Bạn chỉ có một lượt làm bài cho đề này.'
              : ` Bạn có tối đa ${selected?.maxAttempts} lượt làm bài.`}
          </span>
        }
        confirmLabel="Bắt đầu tính giờ"
        cancelLabel="Chưa bắt đầu"
        tone="primary"
        isPending={startMutation.isPending}
        onConfirm={() => selected && startMutation.mutate(selected.id)}
        onClose={() => setStartConfirmOpen(false)}
      />
    </div>
  )
}
