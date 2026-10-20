import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from '@/shared/utils/toast'
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Send, AlertCircle, RotateCcw, CheckCircle2, Headphones, XCircle, Trash2 } from 'lucide-react'
import { Button, Card, ConfirmDialog, Input, Modal } from '@/components/ui'
import { assessmentAdminApi } from '../api/assessmentAdminApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { cn } from '@/shared/utils/cn'
import { assessmentRoutes } from '../paths'
import type { AdminQuestionDto, CourseLevel, QuestionType } from '../types'

interface OptionDraft {
  optionId?: number
  content: string
  isCorrect: boolean
}

export function AssessmentDetailPage() {
  const navigate = useNavigate()
  const { assessmentId } = useParams<{ assessmentId: string }>()
  const id = Number(assessmentId)
  const queryClient = useQueryClient()
  const [showAdd, setShowAdd] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [editingQuestionId, setEditingQuestionId] = useState<number | null>(null)
  const [confirmPublish, setConfirmPublish] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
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
    skillAreas?.find((s) => s.id === skillId)?.name ?? `Skill ${skillId}`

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
      toast.success('Question added successfully.')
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
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to add question.')),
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
      toast.success('Question updated successfully.')
      setShowAdd(false)
      setEditingQuestionId(null)
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to update question.')),
  })

  const deactivateMutation = useMutation({
    mutationFn: (question: AdminQuestionDto) =>
      assessmentAdminApi.deactivateQuestion(question.questionId, detailQuery.data!.updatedAt),
    onSuccess: () => {
      toast.success('Question deactivated.')
      setDeactivateTarget(null)
      invalidate()
    },
    onError: (e: unknown) => {
      setDeactivateTarget(null)
      toast.error(getApiErrorMessage(e, 'Unable to deactivate question.'))
    },
  })

  const reorderMutation = useMutation({
    mutationFn: (questionIds: number[]) =>
      assessmentAdminApi.reorderQuestions(id, questionIds, detailQuery.data!.updatedAt),
    onSuccess: () => {
      toast.success('Question order updated.')
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Unable to reorder questions.')),
  })

  const handleAudioFile = async (file: File | undefined) => {
    if (!file) return
    setUploading(true)
    try {
      const res = await assessmentAdminApi.uploadAudio(file)
      setAudioKey(res.storageKey)
      toast.success('Audio file uploaded.')
    } catch (e: unknown) {
      toast.error(getApiErrorMessage(e, 'Failed to upload audio (mp3/wav/m4a/ogg, max 10MB).'))
    } finally {
      setUploading(false)
    }
  }

  const publishMutation = useMutation({
    mutationFn: (expectedUpdatedAt: string) => assessmentAdminApi.publish(id, expectedUpdatedAt),
    onSuccess: () => {
      toast.success('Assessment published successfully.')
      setConfirmPublish(false)
      invalidate()
    },
    onError: (e: unknown) => {
      setConfirmPublish(false)
      toast.error(getApiErrorMessage(e, 'Publish failed.'))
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
      toast.success('Assessment settings updated.')
      setShowSettings(false)
      invalidate()
    },
    onError: (e: unknown) => toast.error(getApiErrorMessage(e, 'Failed to update settings.')),
  })

  const deleteMutation = useMutation({
    mutationFn: () => assessmentAdminApi.delete(id),
    onSuccess: () => {
      toast.success('Assessment deleted.')
      queryClient.invalidateQueries({ queryKey: ['coord-assessments'] })
      navigate(assessmentRoutes.list)
    },
    onError: (e: unknown) => {
      setConfirmDelete(false)
      toast.error(getApiErrorMessage(e, 'Failed to delete assessment.'))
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
        { label: 'Has at least one question', valid: detailQuery.data.questions.length > 0 },
        {
          label: 'Each question has at least two options and a valid answer',
          valid: detailQuery.data.questions.every((question) =>
            question.options.length >= 2
              && question.options.every((option) => option.content.trim().length > 0)
              && question.options.some((option) => option.isCorrect === true)
              && (question.type !== 'SingleChoice'
                || question.options.filter((option) => option.isCorrect === true).length === 1)),
        },
        {
          label: 'Each question is assigned to a skill area',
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
        <p className="font-semibold text-slate-900">Failed to load assessment details</p>
        <Button variant="outline" onClick={() => detailQuery.refetch()}>
          <RotateCcw className="w-4 h-4" /> Try again
        </Button>
      </div>
    )
  }

  const detail = detailQuery.data
  const isDraft = detail.status === 'Draft'

  return (
    <div className="space-y-6 animate-in fade-in duration-200 text-left">
      <Link to={assessmentRoutes.list}>
        <Button variant="ghost" size="sm" leadingIcon={<ArrowLeft className="w-4 h-4" />}>
          Back to assessments
        </Button>
      </Link>

      <div className="rounded-3xl bg-white border border-slate-200/90 p-6 sm:p-8 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-600">
              {detail.purpose} · {detail.status}
            </span>
            {detail.programName ? (
              <span className="inline-flex items-center font-medium text-sky-700 bg-sky-50 px-2 py-0.5 rounded-full text-[11px] border border-sky-200">
                Program: {detail.programName}
              </span>
            ) : (
              <span className="inline-flex items-center font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full text-[11px]">
                General (All Programs)
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight break-words">{detail.title}</h1>
          <p className="text-sm text-slate-500 mt-1">
            {detail.questions.length} questions · {detail.timeLimitMinutes} mins
            {detail.isStaged && ` · staged (branching ${detail.branchThreshold}%)`}
          </p>
          {detail.description && (
            <p className="text-sm text-slate-600 mt-3 max-w-2xl whitespace-pre-wrap">{detail.description}</p>
          )}
          {detail.deadline && (
            <p className="text-xs text-amber-700 mt-2">Deadline: {new Date(detail.deadline).toLocaleString()}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isDraft && (
            <>
               <Button variant="ghost" onClick={openSettings}>
                 Settings
               </Button>
               <Button variant="outline" leadingIcon={<Plus className="w-4 h-4" />} onClick={openAddQuestion}>
                 Add question
               </Button>
               <Button
                 leadingIcon={<Send className="w-4 h-4" />}
                 onClick={() => setConfirmPublish(true)}
                 disabled={!canPublish}
                 title={!canPublish ? 'Must satisfy all readiness checks before publishing' : 'Publish'}
               >
                 Publish
               </Button>
            </>
          )}
          <Button
            variant="ghost"
            leadingIcon={<Trash2 className="w-4 h-4 text-rose-500" />}
            onClick={() => setConfirmDelete(true)}
            className="text-rose-600 hover:bg-rose-50 hover:text-rose-700"
          >
            Delete
          </Button>
        </div>
      </div>

      {isDraft && (
        <Card className="p-5 border-slate-200 bg-slate-50/70 space-y-3">
          <div>
            <h2 className="font-bold text-slate-900">Pre-publish Readiness Checklist</h2>
            <p className="text-xs text-slate-500 mt-1">The server will also validate these requirements before publishing.</p>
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
          <p className="font-semibold text-slate-900">No questions in this assessment</p>
          <p className="text-sm text-slate-500 mt-1">At least 1 question is required before publishing.</p>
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
                      {q.type === 'SingleChoice' ? 'Single choice' : 'Multiple choices'}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {skillName(q.skillAreaId)}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                      {q.level}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                      {q.points} {q.points === 1 ? 'point' : 'points'}
                    </span>
                    {detail.isStaged && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        Stage {q.stage}
                      </span>
                    )}
                    {q.hasAudio && (
                      <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-700 border border-teal-200 inline-flex items-center gap-1">
                        <Headphones className="w-3 h-3" /> Listening{q.allowedPlays > 0 ? ` ×${q.allowedPlays}` : ''}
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
                    Correct answers are hidden in this view to prevent answer leaks.
                  </p>
                </div>
                {isDraft && (
                  <div className="flex flex-wrap justify-end gap-1.5 pt-3 mt-3 border-t border-slate-100">
                    <Button size="sm" variant="ghost" onClick={() => moveQuestion(index, -1)} disabled={index === 0 || reorderMutation.isPending} title="Move up">
                      <ArrowUp className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => moveQuestion(index, 1)} disabled={index === detail.questions.length - 1 || reorderMutation.isPending} title="Move down">
                      <ArrowDown className="w-4 h-4" />
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => openEditQuestion(q)}>
                      <Pencil className="w-4 h-4" /> Edit
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeactivateTarget(q)} className="text-red-600 hover:text-red-700">
                      <XCircle className="w-4 h-4" /> Remove
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={showSettings}
        onClose={() => setShowSettings(false)}
        title="Placement Test Settings"
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowSettings(false)}>
              Cancel
            </Button>
            <Button
              isLoading={updateSettingsMutation.isPending}
              disabled={!settingsTitle.trim() || settingsTimeLimit <= 0}
              onClick={() => updateSettingsMutation.mutate()}
            >
              Save Settings
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input label="Title" value={settingsTitle} onChange={(e) => setSettingsTitle(e.target.value)} />
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700 tracking-wide" htmlFor="assessment-description">
              Instructions / Description
            </label>
            <textarea
              id="assessment-description"
              value={settingsDescription}
              onChange={(e) => setSettingsDescription(e.target.value)}
              rows={3}
              className="block w-full rounded-xl border border-slate-300 bg-white py-2.5 px-3.5 text-sm text-slate-900 focus:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input label="Time limit (minutes)" type="number" min={1} value={String(settingsTimeLimit)} onChange={(e) => setSettingsTimeLimit(Number(e.target.value))} />
            <Input
              label="Deadline (optional)"
              type="datetime-local"
              value={settingsDeadline}
              onChange={(e) => setSettingsDeadline(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={showAdd}
        onClose={() => { setShowAdd(false); setEditingQuestionId(null); }}
        title={editingQuestionId === null ? 'Add Multiple Choice Question' : 'Edit Multiple Choice Question'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => { setShowAdd(false); setEditingQuestionId(null) }}>
              Cancel
            </Button>
            <Button
              isLoading={addMutation.isPending || updateMutation.isPending}
              disabled={!formValid}
              onClick={() => editingQuestionId === null ? addMutation.mutate() : updateMutation.mutate()}
            >
              {editingQuestionId === null ? 'Add Question' : 'Save Changes'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">Skill</label>
              <select
                value={skillAreaId}
                disabled={editingQuestionId !== null}
                onChange={(e) => setSkillAreaId(e.target.value === '' ? '' : Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="">— Select —</option>
                {(skillsQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">Level</label>
              <select disabled={editingQuestionId !== null} value={level} onChange={(e) => setLevel(e.target.value as CourseLevel)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm disabled:bg-slate-50 disabled:text-slate-400">
                <option value="Beginner">Beginner</option>
                <option value="Elementary">Elementary</option>
                <option value="Intermediate">Intermediate</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-semibold text-slate-700">Question Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as QuestionType)} className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm">
                <option value="SingleChoice">Single Choice</option>
                <option value="MultipleChoice">Multiple Choice</option>
              </select>
            </div>
            <Input label="Points" type="number" value={String(points)} onChange={(e) => setPoints(Number(e.target.value))} />
          </div>
          <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-4 space-y-3">
            <p className="text-sm font-semibold text-teal-800 inline-flex items-center gap-1.5">
              <Headphones className="w-4 h-4" /> Audio File (Listening — optional)
            </p>
            {audioKey ? (
              <p className="text-xs text-teal-700 break-all">
                Attached: <code>{audioKey}</code>{' '}
                <button type="button" className="underline" onClick={() => setAudioKey('')}>remove</button>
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
                {uploading && <span className="text-xs text-slate-500">Uploading…</span>}
              </label>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Transcript (visible to Mentor only)" value={audioTranscript} onChange={(e) => setAudioTranscript(e.target.value)} placeholder="Audio script..." />
              <Input label="Allowed plays (0 = unlimited)" type="number" value={String(allowedPlays)} onChange={(e) => setAllowedPlays(Number(e.target.value))} />
            </div>
          </div>
          <Input label="Question content" value={content} onChange={(e) => setContent(e.target.value)} placeholder="She ___ a student." />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">Options (check correct answer)</span>
              <Button size="sm" variant="outline" onClick={() => setOptions((p) => [...p, { content: '', isCorrect: false }])}>
                <Plus className="w-3.5 h-3.5" /> Add option
              </Button>
            </div>
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleCorrect(i)}
                  title="Mark correct"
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
                  placeholder={`Option ${i + 1}`}
                />
                {options.length > 2 && (
                  <Button size="sm" variant="ghost" onClick={() => setOptions((p) => p.filter((_, x) => x !== i))}>
                    ×
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={confirmPublish}
        title="Publish Assessment?"
        description={
          <span>
            Once published, students will be able to see and take this test. You can still view the test,
            but cannot edit questions that are already in use.
          </span>
        }
        confirmLabel="Publish"
        tone="primary"
        isPending={publishMutation.isPending}
        onConfirm={() => publishMutation.mutate(detail.updatedAt)}
        onClose={() => setConfirmPublish(false)}
      />

      <ConfirmDialog
        isOpen={deactivateTarget !== null}
        title="Remove Question from Test?"
        description={
          <span>
            This question will no longer be included in the draft test and cannot be used to publish until you replace or add a suitable question.
          </span>
        }
        confirmLabel="Remove"
        cancelLabel="Keep"
        tone="warning"
        isPending={deactivateMutation.isPending}
        onConfirm={() => deactivateTarget && deactivateMutation.mutate(deactivateTarget)}
        onClose={() => setDeactivateTarget(null)}
      />

      <ConfirmDialog
        isOpen={confirmDelete}
        title="Delete Assessment?"
        description={
          <span>
            Are you sure you want to delete <strong>{detail.title}</strong>?
            This action will permanently delete the assessment and all associated attempts and questions.
          </span>
        }
        confirmLabel="Delete Assessment"
        tone="danger"
        isPending={deleteMutation.isPending}
        onConfirm={() => deleteMutation.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  )
}
