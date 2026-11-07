import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { normalizeApiError } from '@/shared/api/apiError'
import { toast } from '@/shared/utils/toast'
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  RotateCcw,
  Send,
  Timer,
} from 'lucide-react'
import { Button, Card, ConfirmDialog } from '@/components/ui'
import { placementApi } from '../api/placementApi'
import { AudioPlayer } from '../components/AudioPlayer'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import { cn } from '@/shared/utils/cn'

const QUESTIONS_PER_PAGE = 5

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function buildAnswerPayload(answers: Record<number, number[]>) {
  return Object.entries(answers).map(([questionId, selectedOptionIds]) => ({
    questionId: Number(questionId),
    selectedOptionIds,
  }))
}

export function PlacementTakePage() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const attemptNumericId = Number(attemptId)
  const navigate = useNavigate()
  const location = useLocation() as { state?: { expiresAt?: string } }

  const [answers, setAnswers] = useState<Record<number, number[]>>({})
  const [currentPage, setCurrentPage] = useState(0)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [autoSubmitFailed, setAutoSubmitFailed] = useState(false)
  const [expiresAt] = useState<string | null>(
    () =>
      location.state?.expiresAt ??
      sessionStorage.getItem(`placement-expires-${attemptId}`),
  )
  const [now, setNow] = useState(() => Date.now())
  const answersRef = useRef<Record<number, number[]>>({})
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autoSubmitTriggered = useRef(false)

  const questionsQuery = useQuery({
    queryKey: ['placement', 'attempt', attemptNumericId, 'questions'],
    queryFn: () => placementApi.getAttemptQuestions(attemptNumericId),
    enabled: Number.isFinite(attemptNumericId),
    retry: 1,
  })

  const questions = questionsQuery.data ?? []
  const totalPages = Math.max(1, Math.ceil(questions.length / QUESTIONS_PER_PAGE))
  const pageStart = currentPage * QUESTIONS_PER_PAGE
  const visibleQuestions = questions.slice(pageStart, pageStart + QUESTIONS_PER_PAGE)
  const isLastPage = currentPage === totalPages - 1

  useEffect(() => {
    if (!questionsQuery.data) return

    const restored = questionsQuery.data.reduce<Record<number, number[]>>((result, question) => {
      if (question.selectedOptionIds.length > 0) {
        result[question.questionId] = question.selectedOptionIds
      }
      return result
    }, {})

    answersRef.current = restored
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnswers(restored)
  }, [questionsQuery.data])

  useEffect(() => {
    if (!expiresAt) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [expiresAt])

  const remainingMs = useMemo(
    () => (expiresAt ? new Date(expiresAt).getTime() - now : null),
    [expiresAt, now],
  )

  const saveMutation = useMutation({
    scope: { id: `placement-attempt-${attemptNumericId}-answers` },
    mutationFn: (payload: Array<{ questionId: number; selectedOptionIds: number[] }>) =>
      placementApi.saveAnswers(attemptNumericId, payload),
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Failed to save answers.'))
    },
  })

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (saveTimer.current) {
        clearTimeout(saveTimer.current)
        saveTimer.current = null
      }

      const payload = buildAnswerPayload(answersRef.current)
      if (payload.length > 0 && (remainingMs === null || remainingMs > 0)) {
        try {
          await placementApi.saveAnswers(attemptNumericId, payload)
        } catch (error: unknown) {
          // A request can cross the server-side deadline after the client
          // rendered its last tick. Let SubmitAttempt finalize the attempt
          // instead of leaving the student stuck on a save conflict.
          if (normalizeApiError(error).status !== 409) {
            throw error
          }
        }
      }

      return placementApi.submitAttempt(attemptNumericId)
    },
    onSuccess: (result) => {
      sessionStorage.removeItem(`placement-expires-${attemptId}`)
      toast.success('Assessment submitted and graded successfully!')
      navigate(`/student/placement/attempt/${result.attemptId}/result`, { replace: true })
    },
    onError: (error: unknown) => {
      setConfirmOpen(false)
      if (autoSubmitTriggered.current) {
        setAutoSubmitFailed(true)
      }
      toast.error(getApiErrorMessage(error, 'Submission failed. Please try again.'))
    },
  })

  useEffect(() => {
    if (
      remainingMs !== null
      && remainingMs <= 0
      && questions.length > 0
      && !autoSubmitTriggered.current
      && !submitMutation.isPending
      && !saveMutation.isPending
    ) {
      autoSubmitTriggered.current = true
      setAutoSubmitFailed(false)
      toast.warning('Time is up — auto-submitting your assessment.')
      submitMutation.mutate()
    }
  }, [remainingMs, questions.length, submitMutation, saveMutation.isPending])

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    },
    [],
  )

  const scheduleSave = (next: Record<number, number[]>) => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      const payload = buildAnswerPayload(next)
      if (payload.length > 0 && (remainingMs === null || remainingMs > 0)) {
        saveMutation.mutate(payload)
      }
    }, 800)
  }

  const toggleOption = (questionId: number, optionId: number, multiple: boolean) => {
    setAnswers((previous) => {
      const selected = previous[questionId] ?? []
      const next = {
        ...previous,
        [questionId]: multiple
          ? selected.includes(optionId)
            ? selected.filter((id) => id !== optionId)
            : [...selected, optionId]
          : [optionId],
      }

      answersRef.current = next
      scheduleSave(next)
      return next
    })
  }

  const goToPage = (page: number) => {
    setCurrentPage(Math.max(0, Math.min(page, totalPages - 1)))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const answeredCount = Object.values(answers).filter((selected) => selected.length > 0).length
  const isBusy = submitMutation.isPending || saveMutation.isPending
  const attemptAlreadyFinished =
    questionsQuery.error !== null &&
    normalizeApiError(questionsQuery.error).status === 409

  if (!Number.isFinite(attemptNumericId)) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center">
        <p className="font-semibold text-slate-900">Invalid test attempt.</p>
      </div>
    )
  }

  if (questionsQuery.isError) {
    return (
      <div className="rounded-3xl bg-white border border-red-200 p-8 text-center space-y-4">
        <AlertCircle className="w-10 h-10 text-red-500 mx-auto" />
        <p className="font-semibold text-slate-900">
          {attemptAlreadyFinished ? 'Test attempt already completed' : 'Failed to load test questions'}
        </p>
        {attemptAlreadyFinished ? (
          <Link to={`/student/placement/attempt/${attemptNumericId}/result`}>
            <Button>View results</Button>
          </Link>
        ) : (
          <Button variant="outline" onClick={() => questionsQuery.refetch()}>
            <RotateCcw className="w-4 h-4" /> Try again
          </Button>
        )}
      </div>
    )
  }

  if (questionsQuery.isLoading) {
    return (
      <div className="space-y-4 animate-in fade-in duration-200">
        {[0, 1, 2].map((item) => (
          <div key={item} className="h-40 bg-slate-200 rounded-3xl animate-pulse" />
        ))}
      </div>
    )
  }

  if (questions.length === 0) {
    return (
      <div className="rounded-3xl bg-white border border-amber-200 p-8 text-center space-y-3">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto" />
        <p className="font-semibold text-slate-900">No valid questions found for this assessment.</p>
        <p className="text-sm text-slate-500">Please contact your coordinator for support.</p>
      </div>
    )
  }

  return (
    <div className="space-y-5 animate-in fade-in duration-200 text-left">
      <div className="sticky top-0 z-10 rounded-2xl bg-white/95 backdrop-blur border border-slate-200 px-4 py-3.5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-slate-600 inline-flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-sky-600" />
            Answered <strong className="text-slate-900">{answeredCount}/{questions.length}</strong> questions
            {saveMutation.isPending && <span className="text-slate-400"> · saving…</span>}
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

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-500">
            Page {currentPage + 1}/{totalPages} · {QUESTIONS_PER_PAGE} questions/page
          </span>
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-[75%] pb-1">
            {Array.from({ length: totalPages }, (_, page) => (
              <button
                key={page}
                type="button"
                onClick={() => goToPage(page)}
                aria-label={`Go to page ${page + 1}`}
                aria-current={page === currentPage ? 'page' : undefined}
                className={cn(
                  'shrink-0 h-7 min-w-7 px-2 rounded-lg text-xs font-bold border transition-colors',
                  page === currentPage
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-sky-300',
                )}
              >
                {page + 1}
              </button>
            ))}
          </div>
        </div>
      </div>

      {autoSubmitFailed && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-sm text-amber-800">Unable to auto-submit. Please click retry to complete.</p>
          <Button
            size="sm"
            onClick={() => {
              setAutoSubmitFailed(false)
              submitMutation.mutate()
            }}
            isLoading={submitMutation.isPending}
          >
            Retry
          </Button>
        </div>
      )}

      {visibleQuestions.map((question, index) => {
        const questionNumber = pageStart + index + 1
        const multiple = question.type === 'MultipleChoice'
        const picked = answers[question.questionId] ?? []

        return (
          <Card key={question.questionId} className="p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="shrink-0 w-8 h-8 rounded-full bg-sky-100 text-sky-700 font-bold text-sm flex items-center justify-center">
                {questionNumber}
              </span>
              <div className="flex-1 space-y-3 min-w-0">
                {question.hasAudio && (
                  <AudioPlayer
                    questionId={question.questionId}
                    attemptId={attemptNumericId}
                    allowedPlays={question.allowedPlays}
                  />
                )}
                <p className="font-semibold text-slate-900 break-words">{question.content}</p>
                <p className="text-xs text-slate-400">
                  {multiple ? 'Multiple choices' : 'Single choice'} · {question.points} {question.points === 1 ? 'point' : 'points'}
                </p>
                <div className="space-y-2">
                  {question.options.map((option) => {
                    const active = picked.includes(option.id)
                    return (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => toggleOption(question.questionId, option.id, multiple)}
                        aria-pressed={active}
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
                            multiple ? 'rounded-md' : 'rounded-full',
                            active ? 'border-sky-500 bg-sky-500 text-white' : 'border-slate-300',
                          )}
                        >
                          {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </span>
                        <span className="break-words min-w-0">{option.content}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </Card>
        )
      })}

      <div className="flex items-center justify-between gap-3 pb-8">
        <Button
          variant="outline"
          leadingIcon={<ChevronLeft className="w-4 h-4" />}
          onClick={() => goToPage(currentPage - 1)}
          disabled={currentPage === 0 || isBusy}
        >
          Previous
        </Button>

        {isLastPage ? (
          <Button
            size="lg"
            leadingIcon={<Send className="w-4 h-4" />}
            onClick={() => setConfirmOpen(true)}
            isLoading={isBusy}
            disabled={isBusy}
          >
            Submit test
          </Button>
        ) : (
          <Button
            size="lg"
            leadingIcon={<ChevronRight className="w-4 h-4" />}
            onClick={() => goToPage(currentPage + 1)}
            disabled={isBusy}
          >
            Next
          </Button>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Submit Assessment?"
        description={
          <span>
            You have answered {answeredCount}/{questions.length} questions. Placement tests can <strong>only be taken once</strong> — answers cannot be edited after submission.
          </span>
        }
        confirmLabel="Submit test"
        cancelLabel="Review"
        tone="primary"
        isPending={submitMutation.isPending}
        onConfirm={() => submitMutation.mutate()}
        onClose={() => setConfirmOpen(false)}
      />
    </div>
  )
}
