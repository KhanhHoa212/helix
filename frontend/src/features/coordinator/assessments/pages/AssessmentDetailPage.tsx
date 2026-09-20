import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Send, AlertCircle, RotateCcw, CheckCircle2, Headphones, Upload, XCircle } from 'lucide-react'
import { Button, Card, ConfirmDialog, Input } from '@/components/ui'
import { assessmentAdminApi } from '../api/assessmentAdminApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { ROUTES } from '@/shared/constants'
import { cn } from '@/shared/utils'
import type { AdminQuestionDto, CourseLevel, QuestionType } from '../types'

interface OptionDraft {
  optionId?: number
  content: string
  isCorrect: boolean
}

export function AssessmentDetailPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>()
  const id = Number(assessmentId)
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [deactivateTarget, setDeactivateTarget] = useState<AdminQuestionDto | null>(null)
  const [settingsTitle, setSettingsTitle] = useState('')
  const [settingsDescription, setSettingsDescription] = useState('')
  const [settingsTimeLimit, setSettingsTimeLimit] = useState(30)
  const [settingsElementary, setSettingsElementary] = useState(40)
  const [settingsIntermediate, setSettingsIntermediate] = useState(70)
  const [settingsDeadline, setSettingsDeadline] = useState('')

  // Add-question form
  const [skillAreaId, setSkillAreaId] = useState<number | ''>('')
  const [level, setLevel] = useState<CourseLevel>('Beginner')
  const [type, setType] = useState<QuestionType>('SingleChoice')
  const [content, setContent] = useState('')
  const [points, setPoints] = useState(1)
  const [audioKey, setAudioKey] = useState('')
  const [audioTranscript, setAudioTranscript] = useState('')
  const [allowedPlays, setAllowedPlays] = useState(0)
  const [uploading, setUploading] = useState(false)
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
        stage: 1,
        audioStorageKey: audioKey.trim() || null,
        audioTranscript: audioTranscript.trim() || null,
        allowedPlays,
        options: options.map((o) => ({ content: o.content, isCorrect: o.isCorrect })),
      }),
    onSuccess: () => {
      toast.success('Đã thêm câu hỏi.')
      setShowAdd(false)
      setContent('')
      setAudioKey('')
      setAudioTranscript('')
      setAllowedPlays(0)
      setOptions([
        { content: '', isCorrect: true },
        { content: '', isCorrect: false },
      ])
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Thêm câu hỏi thất bại.')),
  })

  const updateMutation = useMutation({
    mutationFn: () => {
      if (editingQuestionId === null || !detailQuery.data) {
        throw new Error('No question selected.')
      }

      return assessmentAdminApi.updateQuestion(editingQuestionId, {
        content,
        points,
        type,
        allowPracticeReuse: false,
        audioStorageKey: audioKey.trim() || null,
        audioTranscript: audioTranscript.trim() || null,
        allowedPlays,
        options: options.map((o) => ({
          optionId: o.optionId ?? null,
          content: o.content,
          isCorrect: o.isCorrect,
        })),
        expectedUpdatedAt: detailQuery.data.updatedAt,
      })
    },
    onSuccess: () => {
      toast.success('Đã cập nhật câu hỏi.')
      setShowAdd(false)
      setEditingQuestionId(null)
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Cập nhật câu hỏi thất bại.')),
  })

  const deactivateMutation = useMutation({
    mutationFn: (question: AdminQuestionDto) =>
      assessmentAdminApi.deactivateQuestion(question.questionId, detailQuery.data!.updatedAt),
    onSuccess: () => {
      toast.success('Đã ngừng sử dụng câu hỏi.')
      setDeactivateTarget(null)
      invalidate()
    },
    onError: (e: unknown) => {
      setDeactivateTarget(null)
      toast.error(getApiErrorMessage(e, 'Không thể ngừng sử dụng câu hỏi.'))
    },
  })

  const reorderMutation = useMutation({
    mutationFn: (questionIds: number[]) =>
      assessmentAdminApi.reorderQuestions(id, questionIds, detailQuery.data!.updatedAt),
    onSuccess: () => {
      toast.success('Đã cập nhật thứ tự câu hỏi.')
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Không thể đổi thứ tự câu hỏi.')),
  })

  const handleAudioFile = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const res = await assessmentAdminApi.uploadAudio(file)
      setAudioKey(res.storageKey)
      toast.success('Đã tải file nghe lên.')
    } catch (e: unknown) {
      toast.error(getApiErrorMessage(e, 'Tải file nghe thất bại (mp3/wav/m4a/ogg, tối đa 10MB).'))
    } finally {
      setUploading(false)
    }
  }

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

  const updateSettingsMutation = useMutation({
    mutationFn: () => assessmentAdminApi.update(id, {
      title: settingsTitle,
      description: settingsDescription.trim() || null,
      timeLimitMinutes: settingsTimeLimit,
      elementaryThreshold: settingsElementary,
      intermediateThreshold: settingsIntermediate,
      isStaged: detailQuery.data!.isStaged,
      branchThreshold: detailQuery.data!.branchThreshold,
      deadline: settingsDeadline ? new Date(settingsDeadline).toISOString() : null,
      expectedUpdatedAt: detailQuery.data!.updatedAt,
    }),
    onSuccess: () => {
      toast.success('Đã cập nhật cấu hình đề.')
      setShowSettings(false)
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Cập nhật cấu hình thất bại.')),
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
    options.some((o) => o.isCorrect) &&
    (type !== 'SingleChoice' || options.filter((o) => o.isCorrect).length === 1)

  const resetQuestionForm = () => {
    setEditingQuestionId(null)
    setSkillAreaId('')
    setLevel('Beginner')
    setType('SingleChoice')
    setContent('')
    setPoints(1)
    setAudioKey('')
    setAudioTranscript('')
    setAllowedPlays(0)
    setOptions([
      { content: '', isCorrect: true },
      { content: '', isCorrect: false },
    ])
  }

  const openAddQuestion = () => {
    resetQuestionForm()
    setShowAdd(true)
  }

  const openSettings = () => {
    if (!detailQuery.data) return
    setSettingsTitle(detailQuery.data.title)
    setSettingsDescription(detailQuery.data.description ?? '')
    setSettingsTimeLimit(detailQuery.data.timeLimitMinutes)
    setSettingsElementary(detailQuery.data.elementaryThreshold)
    setSettingsIntermediate(detailQuery.data.intermediateThreshold)
    setSettingsDeadline(detailQuery.data.deadline ? new Date(detailQuery.data.deadline).toISOString().slice(0, 16) : '')
    setShowSettings(true)
  }

  const openEditQuestion = (question: AdminQuestionDto) => {
    setEditingQuestionId(question.questionId)
    setSkillAreaId(question.skillAreaId)
    setLevel(question.level)
    setType(question.type)
    setContent(question.content)
    setPoints(question.points)
    setAudioKey(question.audioStorageKey ?? '')
    setAudioTranscript(question.audioTranscript ?? '')
    setAllowedPlays(question.allowedPlays)
    setOptions(question.options.map((option) => ({
      optionId: option.id,
      content: option.content,
      isCorrect: option.isCorrect === true,
    })))
    setShowAdd(true)
  }

  const moveQuestion = (index: number, direction: -1 | 1) => {
    if (!detailQuery.data) return
    const next = [...detailQuery.data.questions]
    const target = index + direction
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    reorderMutation.mutate(next.map((question) => question.questionId))
  }

  const publishChecks = detailQuery.data
    ? [
        { label: 'Có ít nhất một câu hỏi', valid: detailQuery.data.questions.length > 0 },
        {
          label: 'Mỗi câu có ít nhất hai lựa chọn và đáp án hợp lệ',
          valid: detailQuery.data.questions.every((question) =>
            question.options.length >= 2
              && question.options.every((option) => option.content.trim().length > 0)
              && question.options.some((option) => option.isCorrect === true)
              && (question.type !== 'SingleChoice'
                || question.options.filter((option) => option.isCorrect === true).length === 1)),
        },
        {
          label: 'Mỗi câu đã được gắn kỹ năng',
          valid: detailQuery.data.questions.every((question) => question.skillAreaId > 0),
        },
      ]
    : []
  const canPublish = publishChecks.every((check) => check.valid)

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
            {detail.isStaged && ` · phân chặng (rẽ nhánh ${detail.branchThreshold}%)`}
          </p>
          {detail.description && (
            <p className="text-sm text-slate-600 mt-3 max-w-2xl whitespace-pre-wrap">{detail.description}</p>
          )}
          {detail.deadline && (
            <p className="text-xs text-amber-700 mt-2">Hạn làm bài: {new Date(detail.deadline).toLocaleString('vi-VN')}</p>
          )}
        </div>
        <div className="flex gap-2">
          {isDraft && (
            <>
               <Button variant="ghost" onClick={openSettings}>
                 Cấu hình đề
               </Button>
               <Button variant="outline" leadingIcon={<Plus className="w-4 h-4" />} onClick={openAddQuestion}>
                 Thêm câu hỏi
               </Button>
               <Button
                 leadingIcon={<Send className="w-4 h-4" />}
                 onClick={() => setConfirmPublish(true)}
                 disabled={!canPublish}
                 title={!canPublish ? 'Cần hoàn tất kiểm tra đề trước khi xuất bản' : 'Xuất bản'}
               >
                 Xuất bản
               </Button>
            </>
          )}
        </div>
      </div>

      {isDraft && (
        <Card className="p-5 border-slate-200 bg-slate-50/70 space-y-3">
          <div>
            <h2 className="font-bold text-slate-900">Kiểm tra trước khi xuất bản</h2>
            <p className="text-xs text-slate-500 mt-1">Hệ thống vẫn kiểm tra lại ở backend khi bạn publish.</p>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {publishChecks.map((check) => (
              <div key={check.label} className={cn(
                'rounded-xl border px-3 py-2 text-xs font-semibold flex items-start gap-2',
                check.valid ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-800',
              )}>
                {check.valid ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <XCircle className="w-4 h-4 shrink-0" />}
                <span>{check.label}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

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
                    {detail.isStaged && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Chặng {q.stage}
                      </span>
                    )}
                    {q.hasAudio && (
                      <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 inline-flex items-center gap-1">
                        <Headphones className="w-3 h-3" /> Nghe{q.allowedPlays > 0 ? ` ×${q.allowedPlays}` : ''}
                      </span>
                    )}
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
                {isDraft && (
                  <div className="flex flex-wrap justify-end gap-1.5 pt-3 mt-3 border-t border-slate-100">
                    <Button size="sm" variant="ghost" onClick={() => moveQuestion(index, -1)} disabled={index === 0 || reorderMutation.isPending} title="Đưa lên">
                      <ArrowUp className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => moveQuestion(index, 1)} disabled={index === detail.questions.length - 1 || reorderMutation.isPending} title="Đưa xuống">
                      <ArrowDown className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditQuestion(q)}>
                      <Pencil className="w-4 h-4" /> Sửa
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeactivateTarget(q)} className="text-red-600 hover:text-red-700">
                      <XCircle className="w-4 h-4" /> Ngừng dùng
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {showSettings && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 overflow-y-auto" onClick={() => setShowSettings(false)}>
          <div
            className="w-full max-w-xl rounded-2xl bg-white p-6 space-y-4 shadow-xl my-8"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">Cấu hình đề Placement</h2>
            <Input label="Tiêu đề" value={settingsTitle} onChange={(e) => setSettingsTitle(e.target.value)} />
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 tracking-wide" htmlFor="assessment-description">
                Hướng dẫn / mô tả
              </label>
              <textarea
                id="assessment-description"
                value={settingsDescription}
                onChange={(e) => setSettingsDescription(e.target.value)}
                rows={3}
                className="block w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input label="Phút" type="number" min={1} value={String(settingsTimeLimit)} onChange={(e) => setSettingsTimeLimit(Number(e.target.value))} />
              <Input label="Ngưỡng Elementary %" type="number" min={0} max={100} value={String(settingsElementary)} onChange={(e) => setSettingsElementary(Number(e.target.value))} />
              <Input label="Ngưỡng Intermediate %" type="number" min={0} max={100} value={String(settingsIntermediate)} onChange={(e) => setSettingsIntermediate(Number(e.target.value))} />
            </div>
            <Input
              label="Hạn làm bài (tuỳ chọn)"
              type="datetime-local"
              value={settingsDeadline}
              onChange={(e) => setSettingsDeadline(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setShowSettings(false)}>Hủy</Button>
              <Button
                isLoading={updateSettingsMutation.isPending}
                disabled={!settingsTitle.trim() || settingsTimeLimit <= 0 || settingsIntermediate <= settingsElementary}
                onClick={() => updateSettingsMutation.mutate()}
              >
                Lưu cấu hình
              </Button>
            </div>
          </div>
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 overflow-y-auto" onClick={() => setShowAdd(false)}>
          <div
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 space-y-4 shadow-xl my-8"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold text-slate-900">
              {editingQuestionId === null ? 'Thêm câu hỏi trắc nghiệm' : 'Sửa câu hỏi trắc nghiệm'}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-semibold text-slate-700">Kỹ năng</label>
                <select
                  value={skillAreaId}
                  disabled={editingQuestionId !== null}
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
                <select disabled={editingQuestionId !== null} value={level} onChange={(e) => setLevel(e.target.value as CourseLevel)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm disabled:bg-slate-50 disabled:text-slate-400">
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
            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
              <p className="text-sm font-semibold text-teal-800 inline-flex items-center gap-1.5">
                <Headphones className="w-4 h-4" /> File nghe (Listening — tùy chọn)
              </p>
              {audioKey ? (
                <p className="text-xs text-teal-700 break-all">
                  Đã đính kèm: <code>{audioKey}</code>{' '}
                  <button type="button" className="underline" onClick={() => setAudioKey('')}>gỡ</button>
                </p>
              ) : (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="file"
                    accept=".mp3,.wav,.m4a,.ogg,audio/*"
                    disabled={uploading}
                    onChange={(e) => handleAudioFile(e.target.files?.[0])}
                    className="text-xs text-slate-600 file:mr-2 file:rounded-lg file:border file:border-slate-300 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-semibold hover:file:bg-slate-50"
                  />
                  {uploading && <span className="text-xs text-slate-500">Đang tải…</span>}
                </label>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Transcript (chỉ Mentor thấy)" value={audioTranscript} onChange={(e) => setAudioTranscript(e.target.value)} placeholder="Nội dung đoạn nghe…" />
                <Input label="Số lượt nghe (0 = không giới hạn)" type="number" value={String(allowedPlays)} onChange={(e) => setAllowedPlays(Number(e.target.value))} />
              </div>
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
              <Button variant="outline" onClick={() => { setShowAdd(false); setEditingQuestionId(null) }}>Hủy</Button>
              <Button
                isLoading={addMutation.isPending || updateMutation.isPending}
                disabled={!formValid}
                onClick={() => editingQuestionId === null ? addMutation.mutate() : updateMutation.mutate()}
              >
                {editingQuestionId === null ? 'Thêm câu hỏi' : 'Lưu thay đổi'}
              </Button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={confirmPublish}
        title="Xuất bản đề thi?"
        description={
          <span>
            Sau khi xuất bản, học viên sẽ thấy và có thể làm đề này. Bạn vẫn có thể xem đề,
            nhưng không thể sửa các câu hỏi đã được sử dụng.
          </span>
        }
        confirmLabel="Xuất bản"
        tone="primary"
        isPending={publishMutation.isPending}
        onConfirm={() => publishMutation.mutate(detail.updatedAt)}
        onClose={() => setConfirmPublish(false)}
      />

      <ConfirmDialog
        isOpen={deactivateTarget !== null}
        title="Ngừng sử dụng câu hỏi?"
        description={
          <span>
            Câu hỏi này sẽ không còn được tính vào đề nháp và không thể dùng để publish cho đến khi bạn thay thế hoặc thêm câu hỏi phù hợp.
          </span>
        }
        confirmLabel="Ngừng sử dụng"
        cancelLabel="Giữ lại"
        tone="warning"
        isPending={deactivateMutation.isPending}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
      />
    </div>
  )
}
