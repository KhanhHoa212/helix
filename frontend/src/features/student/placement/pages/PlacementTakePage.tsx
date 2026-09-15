import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Timer, Send, AlertCircle, RotateCcw, CheckCircle2 } from 'lucide-react'
import { Button, Card, ConfirmDialog } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { cn } from '@/shared/utils'

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function PlacementTakePage() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const attemptNumericId = Number(attemptId)
  const navigate = useNavigate()
  const location = useLocation() as { state?: { expiresAt?: string } }

  const [answers, setAnswers] = useState<Record<number, number[]>>({})
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [expiresAt] = useState<string | null>(
    () =>
      location.state?.expiresAt ??
      sessionStorage.getItem(`placement-expires-${attemptId}`),
  )
  const [now, setNow] = useState(() => Date.now())
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const questionsQuery = useQuery({
    queryKey: ['placement', 'attempt', attemptNumericId, 'questions'],
    queryFn: () => placementApi.getAttemptQuestions(attemptNumericId),
    enabled: Number.isFinite(attemptNumericId),
    retry: 1,
  })

  const saveMutation = useMutation({
    mutationFn: (payload: Array<{ questionId: number; selectedOptionIds: number[] }>) =>
      placementApi.saveAnswers(attemptNumericId, payload),
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Lưu nháp thất bại.'))
    },
  })

  const submitMutation = useMutation({
    mutationFn: () => placementApi.submitAttempt(attemptNumericId),
    onSuccess: (result) => {
      sessionStorage.removeItem(`placement-expires-${attemptId}`)
      toast.success('Đã nộp bài và chấm điểm xong!')
      navigate(`/student/placement/attempt/${result.attemptId}/result`)
    },
    onError: (error: unknown) => {
      setConfirmOpen(false)
      toast.error(getApiErrorMessage(error, 'Nộp bài thất bại.'))
    },
  })

  // Countdown clock
  useEffect(() => {
    if (!expiresAt) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [expiresAt])

  const remainingMs = useMemo(
    () => (expiresAt ? new Date(expiresAt).getTime() - now : null),
    [expiresAt, now],
  )

  // Auto-submit when time runs out
  useEffect(() => {
    if (remainingMs !== null && remainingMs <= 0 && !submitMutation.isSuccess) {
      toast.warning('Hết giờ — hệ thống tự nộp bài của bạn.')
      submitMutation.mutate()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingMs])

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    },
    [],
  )

  const scheduleSave = (next: Record<number, number[]>) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const payload = Object.entries(next).map(([questionId, selectedOptionIds]) => ({
        questionId: Number(questionId),
        selectedOptionIds,
      }))
      if (payload.length > 0) saveMutation.mutate(payload)
    }, 800)
  }

  const toggleOption = (questionId: number, optionId: number, multi: boolean) => {
    setAnswers((prev) => {
      const current = prev[questionId] ?? []
      let next: Record<number, number[]>
      if (multi) {
        next = {
          ...prev,
          [questionId]: current.includes(optionId)
            ? current.filter((id) => id !== optionId)
            : [...current, optionId],
        }
      } else {
        next = { ...prev, [questionId]: [optionId] }
      }
      scheduleSave(next)
      return next
    })
  }

  if (!Number.isFinite(attemptNumericId)) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center">
        <p className="font-semibold text-slate-900">Lượt làm bài không hợp lệ.</p>
      </div>
    )
  }

  if (questionsQuery.isLoading) {
    return (
      <div className="space-y-4 animate-in fade-in duration-200">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 bg-slate-200 rounded-3xl animate-pulse" />
        ))}
      </div>
    )
  }

  if (questionsQuery.isError) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">Không tải được đề thi</p>
        <Button variant="outline" onClick={() => questionsQuery.refetch()}>
          <RotateCcw className="w-4 h-4" /> Thử lại
        </Button>
      </div>
    )
  }

  const questions = questionsQuery.data ?? []
  const answeredCount = Object.keys(answers).length

  return (
    <div className="space-y-5 animate-in fade-in duration-200 text-left">
      <div className="sticky top-0 z-10 rounded-2xl bg-white/95 backdrop-blur border border-slate-200 px-5 py-3.5 flex items-center justify-between shadow-sm">
        <span className="text-sm text-slate-600">
          Đã chọn <strong className="text-slate-900">{answeredCount}/{questions.length}</strong> câu
          {saveMutation.isPending && <span className="text-slate-400"> · đang lưu…</span>}
        </span>
        {remainingMs !== null && (
          <span
            className={cn(
              'inline-flex items-center gap-1.5 font-bold tabular-nums px-3 py-1.5 rounded-full text-sm',
              remainingMs < 5 * 60 * 1000
                ? 'bg-red-50 text-red-700 border border-red-200'
                : 'bg-sky-50 text-sky-700 border border-sky-200',
            )}
          >
            <Timer className="w-4 h-4" /> {formatRemaining(remainingMs)}
          </span>
        )}
      </div>

      {questions.map((q, index) => {
        const multi = q.type === 'MultipleChoice'
        const picked = answers[q.questionId] ?? []
        return (
          <Card key={q.questionId} className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="shrink-0 w-8 h-8 rounded-full bg-sky-100 text-sky-700 font-bold text-sm flex items-center justify-center">
                {index + 1}
              </span>
              <div className="flex-1 space-y-3">
                <p className="font-semibold text-slate-900">{q.content}</p>
                <p className="text-xs text-slate-400">
                  {multi ? 'Chọn nhiều đáp án' : 'Chọn 1 đáp án'} · {q.points} điểm
                </p>
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const active = picked.includes(opt.id)
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleOption(q.questionId, opt.id, multi)}
                        className={cn(
                          'w-full text-left px-4 py-2.5 rounded-xl border text-sm transition-all flex items-center gap-2.5',
                          active
                            ? 'border-sky-500 bg-sky-50 text-sky-900 font-medium'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700',
                        )}
                      >
                        <span
                          className={cn(
                            'shrink-0 w-5 h-5 border-2 flex items-center justify-center',
                            multi ? 'rounded-md' : 'rounded-full',
                            active ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300',
                          )}
                        >
                          {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </span>
                        {opt.content}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </Card>
        )
      })}

      <div className="flex justify-end pb-8">
        <Button
          size="lg"
          leadingIcon={<Send className="w-4 h-4" />}
          onClick={() => setConfirmOpen(true)}
          isLoading={submitMutation.isPending}
        >
          Nộp bài
        </Button>
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Nộp bài kiểm tra?"
        description={
          <span>
            Bạn đã chọn {answeredCount}/{questions.length} câu.
            Bài placement <strong>chỉ làm 1 lần</strong> — nộp xong không sửa được.
          </span>
        }
        confirmLabel="Nộp bài"
        cancelLabel="Xem lại"
        tone="primary"
        isPending={submitMutation.isPending}
        onConfirm={() => submitMutation.mutate()}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  )
}
