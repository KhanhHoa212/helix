import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, Plus, Send, AlertCircle, RotateCcw, CheckCircle2 } from 'lucide-react'
import { Button, Card, ConfirmDialog, Input } from '@/components/ui'
import { assessmentAdminApi } from '../api/assessmentAdminApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { ROUTES } from '@/shared/constants'
import { cn } from '@/shared/utils'
import type { CourseLevel, QuestionType } from '../types'

interface OptionDraft {
  content: string
  isCorrect: boolean
}

export function AssessmentDetailPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>()
  const id = Number(assessmentId)
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [confirmPublish, setConfirmPublish] = useState(false)

  // Add-question form
  const [skillAreaId, setSkillAreaId] = useState<number | ''>('')
  const [level, setLevel] = useState<CourseLevel>('Beginner')
  const [type, setType] = useState<QuestionType>('SingleChoice')
  const [content, setContent] = useState('')
  const [points, setPoints] = useState(1)
  const [options, setOptions] = useState<OptionDraft[]>([
    { content: '', isCorrect: true },
    { content: '', isCorrect: false },
  ])

  const detailQuery = useQuery({
    queryKey: ['coord-assessment', id],
    queryFn: () => assessmentAdminApi.getDetail(id),
    enabled: Number.isFinite(id),
  })

  const { data: skillAreas } = useQuery({
    queryKey: ['skill-areas'],
    queryFn: assessmentAdminApi.getSkillAreas,
    staleTime: 10 * 60 * 1000,
  })

  const skillName = (skillId: number) =>
    skillAreas?.find((s) => s.id === skillId)?.name ?? `Kỹ năng ${skillId}`

  const skillsQuery = useQuery({
    queryKey: ['skill-areas'],
    queryFn: assessmentAdminApi.getSkillAreas,
    enabled: showAdd,
  })

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['coord-assessment', id] })
    queryClient.invalidateQueries({ queryKey: ['coord-assessments'] })
  }

  const addMutation = useMutation({
    mutationFn: () =>
      assessmentAdminApi.addQuestion(id, {
        skillAreaId: Number(skillAreaId),
        level,
        type,
        content,
        points,
        visibility: 'PlacementOnly',
        allowPracticeReuse: false,
        options: options.map((o) => ({ content: o.content, isCorrect: o.isCorrect })),
      }),
    onSuccess: () => {
      toast.success('Đã thêm câu hỏi.')
      setShowAdd(false)
      setContent('')
      setOptions([
        { content: '', isCorrect: true },
        { content: '', isCorrect: false },
      ])
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Thêm câu hỏi thất bại.')),
  })

  const publishMutation = useMutation({
    mutationFn: (expectedUpdatedAt: string) => assessmentAdminApi.publish(id, expectedUpdatedAt),
    onSuccess: () => {
      toast.success('Đã xuất bản đề thi.')
      setConfirmPublish(false)
      invalidate()
    },
    onError: (e: unknown) => {
      setConfirmPublish(false)
      toast.error(getApiErrorMessage(e, 'Xuất bản thất bại.'))
    },
  })

  const setOption = (index: number, patch: Partial<OptionDraft>) =>
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, ...patch } : o)))

  const toggleCorrect = (index: number) =>
    setOptions((prev) =>
      type === 'SingleChoice'
        ? prev.map((o, i) => ({ ...o, isCorrect: i === index }))
        : prev.map((o, i) => (i === index ? { ...o, isCorrect: !o.isCorrect } : o))
    )

  const formValid =
    content.trim().length > 0 &&
    skillAreaId !== '' &&
    points > 0 &&
    options.length >= 2 &&
    options.every((o) => o.content.trim().length > 0) &&
    options.some((o) => o.isCorrect)

  if (detailQuery.isLoading) {
    return <div className="h-48 bg-slate-200 rounded-3xl animate-pulse" />
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">Không tải được chi tiết đề</p>
        <Button variant="outline" onClick={() => detailQuery.refetch()}>
          <RotateCcw className="w-4 h-4" /> Thử lại
        </Button>
      </div>
    )
  }

  const detail = detailQuery.data
  const isDraft = detail.status === 'Draft'

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <Link to={ROUTES.COORDINATOR_ASSESSMENTS}>
        <Button variant="ghost" size="sm" leadingIcon={<ArrowLeft className="w-4 h-4" />}>
          Về danh sách đề
        </Button>
      </Link>

      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600">
            {detail.purpose} · {detail.status}
          </span>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight break-words">{detail.title}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {detail.questions.length} câu · {detail.timeLimitMinutes} phút · ngưỡng {detail.elementaryThreshold}% / {detail.intermediateThreshold}%
          </p>
        </div>
        <div className="flex gap-2">
          {isDraft && (
            <>
              <Button variant="outline" leadingIcon={<Plus className="w-4 h-4" />} onClick={() => setShowAdd(true)}>
                Thêm câu hỏi
              </Button>
              <Button leadingIcon={<Send className="w-4 h-4" />} onClick={() => setConfirmPublish(true)}>
                Xuất bản
              </Button>
            </>
          )}
        </div>
      </div>

      {detail.questions.length === 0 ? (
        <div className="rounded-3xl bg-white border border-slate-200 p-10 text-center">
          <p className="font-semibold text-slate-900">Đề chưa có câu hỏi nào</p>
          <p className="text-sm text-slate-500 mt-1">Cần ít nhất 1 câu hỏi mới xuất bản được.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {detail.questions.map((q, index) => (
            <Card key={q.questionId} className="p-5">
              <div className="flex items-start gap-3 min-w-0">
                <span className="shrink-0 w-8 h-8 rounded-full bg-sky-100 text-sky-700 font-bold text-sm flex items-center justify-center">
                  {index + 1}
                </span>
                <div className="flex-1 min-w-0 space-y-2">
                  <p className="font-semibold text-slate-900 break-words">{q.content}</p>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {q.type === 'SingleChoice' ? '1 đáp án đúng' : 'Nhiều đáp án đúng'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {skillName(q.skillAreaId)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {q.level}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      {q.points} điểm
                    </span>
                  </div>
                  <ol className="space-y-1.5">
                    {q.options.map((o, oi) => (
                      <li
                        key={o.id}
                        className="flex items-start gap-2.5 text-sm px-3 py-2 rounded-xl border border-slate-200 text-slate-700 bg-slate-50/60"
                      >
                        <span className="shrink-0 w-5 h-5 mt-0.5 rounded-md bg-white border border-slate-300 text-[11px] font-bold text-slate-500 flex items-center justify-center">
                          {String.fromCharCode(65 + oi)}
                        </span>
                        <span className="break-words min-w-0">{o.content}</span>
                      </li>
                    ))}
                  </ol>
                  <p className="text-[11px] text-slate-400">
                    Đáp án đúng được ẩn ở chế độ xem này để chống lộ đề.
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 overflow-y-auto" onClick={() => setShowAdd(false)}>
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 space-y-4 shadow-xl my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">Thêm câu hỏi trắc nghiệm</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Kỹ năng</label>
                <select
                  value={skillAreaId}
                  onChange={(e) => setSkillAreaId(e.target.value === '' ? '' : Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
                >
                  <option value="">— Chọn —</option>
                  {(skillsQuery.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Trình độ</label>
                <select value={level} onChange={(e) => setLevel(e.target.value as CourseLevel)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                  <option value="Beginner">Beginner</option>
                  <option value="Elementary">Elementary</option>
                  <option value="Intermediate">Intermediate</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Loại câu</label>
                <select value={type} onChange={(e) => setType(e.target.value as QuestionType)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                  <option value="SingleChoice">1 đáp án đúng</option>
                  <option value="MultipleChoice">Nhiều đáp án đúng</option>
                </select>
              </div>
              <Input label="Điểm" type="number" value={String(points)} onChange={(e) => setPoints(Number(e.target.value))} />
            </div>
            <Input label="Nội dung câu hỏi" value={content} onChange={(e) => setContent(e.target.value)} placeholder="She ___ a student." />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">Các lựa chọn (tick đáp án đúng)</span>
                <Button size="sm" variant="outline" onClick={() => setOptions((p) => [...p, { content: '', isCorrect: false }])}>
                  <Plus className="w-3.5 h-3.5" /> Thêm lựa chọn
                </Button>
              </div>
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleCorrect(i)}
                    title="Đánh dấu đúng"
                    className={cn(
                      'shrink-0 w-6 h-6 border-2 flex items-center justify-center',
                      type === 'SingleChoice' ? 'rounded-full' : 'rounded-md',
                      o.isCorrect ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300'
                    )}
                  >
                    {o.isCorrect && <CheckCircle2 className="w-4 h-4" />}
                  </button>
                  <Input
                    value={o.content}
                    onChange={(e) => setOption(i, { content: e.target.value })}
                    placeholder={`Lựa chọn ${i + 1}`}
                  />
                  {options.length > 2 && (
                    <Button size="sm" variant="ghost" onClick={() => setOptions((p) => p.filter((_, x) => x !== i))}>
                      ×
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowAdd(false)}>Hủy</Button>
              <Button isLoading={addMutation.isPending} disabled={!formValid} onClick={() => addMutation.mutate()}>
                Thêm câu hỏi
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmPublish}
        title="Xuất bản đề thi?"
        description="Sau khi xuất bản, học viên sẽ thấy và có thể làm đề này."
        confirmLabel="Xuất bản"
        tone="primary"
        isPending={publishMutation.isPending}
        onConfirm={() => publishMutation.mutate(detail.updatedAt)}
        onClose={() => setConfirmPublish(false)}
      />
    </div>
  )
}
