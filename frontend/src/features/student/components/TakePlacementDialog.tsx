import { useMutation, useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { toast } from '@/shared/utils/toast'
import { Clock, FileQuestion, GraduationCap, Play, Sparkles } from 'lucide-react'
import { Button, Modal } from '@/components/ui'
import { placementApi } from '../placement/api/placementApi'
import { getApiErrorMessage } from '@/shared/api/getApiErrorMessage'
import type { ActiveAssessment } from '../placement/types'

interface TakePlacementDialogProps {
  open: boolean
  onClose: () => void
  assessment?: ActiveAssessment | null
  onRemindLater?: () => void
}

const FINAL_ATTEMPT_STATUSES = new Set(['Graded', 'Submitted', 'Expired'])

export function TakePlacementDialog({
  open,
  onClose,
  assessment: initialAssessment,
  onRemindLater,
}: TakePlacementDialogProps) {
  const navigate = useNavigate()

  const { data: activeList, isLoading } = useQuery({
    queryKey: ['placement', 'active'],
    queryFn: placementApi.getActive,
    enabled: open && !initialAssessment,
    staleTime: 60 * 1000,
  })

  const test =
    initialAssessment ??
    activeList?.find((a) => a.purpose === 'Placement') ??
    null

  const isCompleted = test?.studentAttemptStatus
    ? FINAL_ATTEMPT_STATUSES.has(test.studentAttemptStatus)
    : false
  const isInProgress = test?.studentAttemptStatus === 'InProgress'

  const startMutation = useMutation({
    mutationFn: () => {
      if (!test) throw new Error('No available placement test found.')
      return placementApi.startAttempt(test.id)
    },
    onSuccess: (result) => {
      if (!test) return
      onClose()
      sessionStorage.setItem(`placement-expires-${result.attemptId}`, result.expiresAt)
      navigate(`/student/placement/take/${result.attemptId}`, {
        state: { assessmentId: test.id, expiresAt: result.expiresAt },
      })
    },
    onError: (error: unknown) => {
      toast.error(getApiErrorMessage(error, 'Unable to start assessment.'))
    },
  })

  if (!open || isCompleted) return null

  return (
    <Modal
      open={open}
      onClose={startMutation.isPending ? undefined : onClose}
      size="md"
      title={
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-700">
            <GraduationCap size={22} />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-sky-700 block">
              Next Step · Placement Test
            </span>
            <span className="text-lg font-bold text-slate-900">
              Initial Proficiency Assessment
            </span>
          </div>
        </div>
      }
      description="Congratulations on completing your learning profile! Take this quick assessment so HELIX can match you with the best class."
      footer={
        <div className="flex w-full items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            disabled={startMutation.isPending}
            onClick={() => {
              try {
                sessionStorage.setItem('helix_placement_remind_dismissed', 'true')
              } catch {
                // Ignore storage errors
              }
              onRemindLater?.()
              onClose()
            }}
          >
            Remind me later
          </Button>
          <Button
            type="button"
            leadingIcon={<Play className="w-4 h-4" />}
            isLoading={startMutation.isPending}
            disabled={isLoading || !test}
            onClick={() => startMutation.mutate()}
          >
            {isInProgress ? 'Continue test' : 'Start test'}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-left py-1">
        {isLoading ? (
          <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        ) : test ? (
          <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-bold text-slate-900 text-base">{test.title}</h3>
              {isInProgress && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                  In progress
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <FileQuestion className="w-4 h-4 text-sky-600" />
                {test.questionCount} questions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-sky-600" />
                {test.timeLimitMinutes} mins
              </span>
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                Single attempt only
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed border-t border-sky-100 pt-2.5">
              There is one assigned placement test. Clicking <strong>Start test</strong> will take you directly into the test interface and start the timer immediately.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center text-sm text-slate-600">
            No placement test is currently published. You can take it later from your <strong>Learning profile</strong>.
          </div>
        )}

        <div className="flex items-start gap-2.5 text-xs text-slate-500 px-1">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            If you are busy right now, click <strong>Remind me later</strong>. You can always access and start the test anytime from your <strong>Learning profile</strong>.
          </span>
        </div>
      </div>
    </Modal>
  )
}
