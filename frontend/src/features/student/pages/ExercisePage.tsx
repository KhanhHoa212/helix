import {
  studentText,
  studentMessage,
  StudentNotice,
} from "@/features/student/i18n";
import { useTranslation } from "@/shared/i18n";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { UiError } from "@/shared/i18n/message";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SubmissionComments } from "@/features/grades/components/SubmissionComments";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  ListChecks,
  Lock,
  Save,
  Send,
  Star,
  X,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { ExerciseAudioPlayer } from "@/features/exercises/components/ExerciseAudioPlayer";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import { submissionAiFeedbackApi } from "@/features/submissions/api/submissionAiFeedbackApi";
import type {
  SubmissionAiFeedback,
  SubmissionExerciseQuestionReview,
  SubmissionExerciseReview,
} from "@/features/submissions/types";
import {
  answerPayload,
  pendingQuestionImages,
} from "@/features/exercises/model";
import type { StudentExercise } from "@/features/exercises/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import {
  findCachedAssignment,
  invalidateAssignmentCaches,
  studentClassKeys,
} from "@/features/student/api/studentClassQueries";
import { studentSlotPath } from "@/features/student/assignmentNavigation";
import { PostSubmissionFeedback } from "@/features/student/components/PostSubmissionFeedback";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

export default function ExercisePage({
  mode = "summary",
}: {
  mode?: "summary" | "review";
}) {
  useTranslation("studentAssignments");
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const validId =
    /^\d+$/.test(assignmentId ?? "") && Number.isSafeInteger(id) && id > 0;
  const queryClient = useQueryClient();

  const cached = validId ? findCachedAssignment(queryClient, id) : null;

  const context = useQuery({
    queryKey: studentClassKeys.assignment(id),
    queryFn: async ({ signal }) => {
      const page = await assignmentsApi.list(
        { assignmentId: id, pageSize: 1 },
        { signal },
      );
      return page.items.find((item) => item.id === id) ?? null;
    },
    enabled: validId,
    staleTime: 60_000,
    initialData: cached?.data,
    initialDataUpdatedAt: cached?.updatedAt,
  });

  const assignment = context.data ?? undefined;
  const slotPath = assignment?.sessionId
    ? `${studentSlotPath(assignment.classId, assignment.sessionId)}?view=tasks`
    : assignment
      ? `/student/classes/${assignment.classId}?view=tasks`
      : undefined;

  const query = useQuery({
    queryKey: ["student-exercise", id],
    queryFn: ({ signal }) => exercisesApi.student(id, signal),
    enabled: validId,
    staleTime: 30_000,
  });

  // Start fetching exercise review in parallel when submissionId is already known from cached assignment.
  const knownSubmissionId =
    query.data?.submissionId ??
    (assignment?.currentSubmission &&
    assignment.currentSubmission.status !== "NotSubmitted"
      ? assignment.currentSubmission.id
      : undefined);

  useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-review", knownSubmissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(knownSubmissionId!, signal),
    enabled: Boolean(knownSubmissionId),
    staleTime: 30_000,
  });

  if (!validId) {
    return (
      <ErrorState error={{ message: studentText("assignmentNotFound") }} />
    );
  }
  if (query.isPending) {
    return (
      <main className="mx-auto min-w-0 max-w-[1440px]">
        <SkeletonState rows={5} />
      </main>
    );
  }
  if (!query.data) {
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const scoreHidden =
    query.data.showScoreImmediately === false &&
    query.data.submissionStatus !== "Returned";
  if (mode === "review" && (!query.data.submissionId || scoreHidden)) {
    return <Navigate to={`/student/assignments/${id}/exercise`} replace />;
  }

  return (
    <ExerciseForm
      key={`${id}-${query.data.submissionId ?? "draft"}`}
      data={query.data}
      mode={mode}
      className={assignment?.className}
      assignmentMaxScore={assignment?.maxScore}
      slotPath={slotPath}
      onSubmitted={async () => {
        invalidateAssignmentCaches(queryClient, id, assignment?.classId);
        await queryClient.invalidateQueries({
          queryKey: ["submission-exercise-review"],
        });
        const result = await query.refetch({ throwOnError: true });
        return result.data!;
      }}
    />
  );
}

function ScoreRing({
  percent,
  tone,
}: {
  percent: number;
  tone: "emerald" | "brand" | "amber";
}) {
  const safe = Math.max(0, Math.min(100, percent));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - safe / 100);
  const strokeClass =
    tone === "emerald"
      ? "stroke-emerald-600"
      : tone === "amber"
        ? "stroke-amber-500"
        : "stroke-brand-600";

  return (
    <div className="relative grid h-24 w-24 shrink-0 place-items-center">
      <svg
        viewBox="0 0 96 96"
        className="h-24 w-24 -rotate-90"
        aria-hidden="true"
      >
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          strokeWidth="8"
          className="stroke-line"
        />
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className={cn("transition-all duration-500", strokeClass)}
        />
      </svg>
      <span className="absolute text-lg font-extrabold tabular-nums text-ink">
        {safe}%
      </span>
    </div>
  );
}

function ExerciseForm({
  data,
  mode,
  className: courseClassName,
  assignmentMaxScore,
  onSubmitted,
  slotPath,
}: {
  data: StudentExercise;
  mode: "summary" | "review";
  className?: string;
  assignmentMaxScore?: number;
  onSubmitted: () => Promise<StudentExercise>;
  slotPath?: string;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.answers.map((a) => [a.questionId, a.value])),
  );
  const currentValues = useRef(values);
  const draftVersion = useRef(data.draftUpdatedAt);
  const saving = useRef(false);
  const activeSavePromise = useRef<Promise<boolean> | null>(null);
  const submitting = useRef(false);
  const autoSavePaused = useRef(false);
  const [reviewFilter, setReviewFilter] = useState<"all" | "wrong">("all");
  const [serverOffset] = useState(
    () => Date.parse(data.serverNow) - Date.now(),
  );
  const [dirty, setDirty] = useState(false);
  const [commentDirty, setCommentDirty] = useState(false);
  const [commentPosting, setCommentPosting] = useState(false);
  const [selected, setSelected] = useState(0);
  const [showQuestionList, setShowQuestionList] = useState(false);
  const [starred, setStarred] = useState<Record<string, boolean>>({});

  const submissionId = data.submissionId;
  const pollCountRef = useRef<{ submissionId: number | null; count: number }>({
    submissionId: null,
    count: 0,
  });
  const [exhaustedSubmissionId, setExhaustedSubmissionId] = useState<
    number | null
  >(null);
  const pollExhausted = Boolean(
    submissionId && exhaustedSubmissionId === submissionId,
  );

  const reviewQuery = useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-review", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(submissionId!, signal),
    enabled: Boolean(submissionId),
    staleTime: 30_000,
  });
  const review = reviewQuery.data;

  const { data: aiFeedback } = useQuery<SubmissionAiFeedback>({
    queryKey: ["submission-ai-feedback", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getAiFeedback(submissionId!, signal),
    enabled: Boolean(submissionId),
    staleTime: 30_000,
    refetchInterval: (query) => {
      const status = query.state.data?.generationStatus;
      if (status !== "Pending" && status !== "Processing") return false;
      const currentSub = submissionId ?? null;
      if (pollCountRef.current.submissionId !== currentSub) {
        pollCountRef.current = { submissionId: currentSub, count: 0 };
      }
      pollCountRef.current.count += 1;
      if (pollCountRef.current.count >= 20) {
        setExhaustedSubmissionId(currentSub);
        return false;
      }
      return 3000;
    },
  });

  const reviewMap = useMemo(() => {
    if (!review?.questions)
      return new Map<string, SubmissionExerciseQuestionReview>();
    return new Map(review.questions.map((q) => [q.questionId, q]));
  }, [review]);

  const reviewing = Boolean(submissionId);
  const isReturned = data.submissionStatus === "Returned";
  const scoreVisible =
    review?.scoreVisible ?? (isReturned || (data.showScoreImmediately ?? true));
  const feedbackVisible =
    review?.feedbackVisible ??
    (scoreVisible && (isReturned || (data.showFeedbackImmediately ?? true)));
  const autoGradedPossiblePoints = review?.requiresManualGrading
    ? review.questions
        .filter(
          (question) =>
            question.kind !== "Essay" && question.kind !== "FillBlank",
        )
        .reduce((total, question) => total + question.points, 0)
    : (review?.possiblePoints ?? 0);

  const wrongQuestions = useMemo(
    () =>
      data.questions.filter((q) => reviewMap.get(q.id)?.isCorrect === false),
    [data.questions, reviewMap],
  );
  const correctCount = useMemo(
    () => review?.questions.filter((q) => q.isCorrect === true).length ?? 0,
    [review],
  );
  const manualPendingCount = useMemo(
    () =>
      review?.questions.filter(
        (q) =>
          q.kind === "Essay" || q.kind === "FillBlank" || q.isCorrect === null,
      ).length ?? 0,
    [review],
  );
  const hasOfficialScore = review?.officialScore != null;
  const displayEarned = hasOfficialScore
    ? review!.officialScore!
    : (review?.earnedPoints ?? 0);
  const displayPossible = hasOfficialScore
    ? (assignmentMaxScore ?? review?.possiblePoints ?? 0)
    : review?.requiresManualGrading
      ? autoGradedPossiblePoints
      : (review?.possiblePoints ?? 0);
  const displayPercent =
    displayPossible > 0
      ? Math.round((displayEarned / displayPossible) * 100)
      : 0;

  const toggleStar = useCallback((questionId: string) => {
    setStarred((prev) => ({ ...prev, [questionId]: !prev[questionId] }));
  }, []);

  const starredCount = useMemo(
    () => Object.values(starred).filter(Boolean).length,
    [starred],
  );

  const questionPanel = useRef<HTMLElement>(null);
  function selectQuestion(index: number) {
    setSelected(index);
    if (window.innerWidth < 1024) {
      window.requestAnimationFrame(() =>
        questionPanel.current?.scrollIntoView({ block: "start" }),
      );
    }
  }

  const question =
    data.questions[Math.min(selected, data.questions.length - 1)];
  const [busy, setBusy] = useState(false);
  const [submissionConfirmed, setSubmissionConfirmed] = useState(false);
  const [saveStatus, setSaveStatus] = useState<UiError | string>(
    studentMessage("draftLoaded"),
  );
  const [error, setError] = useState<UiError | string>("");
  const [loadedImages, setLoadedImages] = useState<Record<string, string>>({});
  const [refreshingImages, setRefreshingImages] = useState(false);
  const pendingImages = pendingQuestionImages(
    data.questions,
    data.imageUrls,
    loadedImages,
  );
  const [confirm, setConfirm] = useState(false);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const closed =
    submissionConfirmed ||
    !data.acceptingAnswers ||
    now + serverOffset >= Date.parse(data.deadline);
  const answered = data.questions.filter((q) =>
    (values[q.id] ?? "").trim(),
  ).length;
  const answerPercent = data.questions.length
    ? Math.round((answered / data.questions.length) * 100)
    : 0;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const navigation = useUnsavedChanges(dirty || commentDirty || busy);

  const save = useCallback(async (): Promise<boolean> => {
    if (
      saving.current ||
      submitting.current ||
      submissionConfirmed ||
      !data.acceptingAnswers ||
      Date.now() + serverOffset >= Date.parse(data.deadline)
    )
      return false;
    saving.current = true;
    setSaveStatus(studentMessage("saving"));
    const snapshot = currentValues.current;
    const payload = answerPayload(snapshot);
    const runSave = (async () => {
      try {
        const result = await exercisesApi.saveResponse(
          data.assignmentId,
          payload,
          draftVersion.current,
        );
        draftVersion.current = result.updatedAt;
        queryClient.setQueryData<StudentExercise>(
          ["student-exercise", data.assignmentId],
          (prev) =>
            prev
              ? { ...prev, answers: payload, draftUpdatedAt: result.updatedAt }
              : prev,
        );
        if (currentValues.current === snapshot) {
          setDirty(false);
          setSaveStatus(studentMessage("draftSaved"));
        } else setSaveStatus(studentMessage("newUnsavedChanges"));
        setError("");
        return true;
      } catch (failure) {
        autoSavePaused.current = true;
        setSaveStatus(studentMessage("notSaved"));
        setError(
          studentMessage("yourAnswersAreStillOnScreenTrySaving", {
            error: getErrorMessage(normalizeApiError(failure)),
          }),
        );
        return false;
      } finally {
        saving.current = false;
        activeSavePromise.current = null;
      }
    })();
    activeSavePromise.current = runSave;
    return runSave;
  }, [
    data.assignmentId,
    data.acceptingAnswers,
    data.deadline,
    queryClient,
    serverOffset,
    submissionConfirmed,
  ]);

  useEffect(() => {
    if (!dirty || closed || confirmReload) return;
    const timer = window.setInterval(() => {
      if (!autoSavePaused.current) void save();
    }, 1800);
    return () => window.clearInterval(timer);
  }, [values, dirty, closed, confirmReload, save]);

  function change(id: string, value: string) {
    autoSavePaused.current = false;
    const next = { ...currentValues.current, [id]: value };
    currentValues.current = next;
    setValues(next);
    setDirty(true);
    setSaveStatus(studentMessage("unsavedChanges"));
  }

  async function submit() {
    if (submitting.current || closed) return;
    if (pendingImages.length) {
      setError(studentMessage("someQuestionImagesHaveNotLoadedReloadImages"));
      setConfirm(false);
      return;
    }
    submitting.current = true;
    setBusy(true);
    setConfirm(false);
    setError("");
    if (activeSavePromise.current) {
      await activeSavePromise.current;
    }
    const answers = answerPayload(currentValues.current);
    const fingerprint = JSON.stringify(answers);
    if (request.current?.fingerprint !== fingerprint)
      request.current = { fingerprint, key: crypto.randomUUID() };
    let accepted = false;
    try {
      await exercisesApi.submit(
        data.assignmentId,
        answers,
        request.current.key,
      );
      accepted = true;
      setSubmissionConfirmed(true);
      setDirty(false);
      await onSubmitted();
    } catch (failure) {
      setError(
        accepted
          ? studentMessage("yourSubmissionWasReceivedButItsStatusCould")
          : studentMessage("submissionHasNotBeenConfirmedYourAnswersAre", {
              error: getErrorMessage(normalizeApiError(failure)),
            }),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function withdraw() {
    if (
      submitting.current ||
      !data.canWithdraw ||
      !data.submissionId ||
      !data.submissionUpdatedAt
    )
      return;
    submitting.current = true;
    setBusy(true);
    setConfirmWithdraw(false);
    setError("");
    try {
      await submissionsApi.withdraw(
        data.submissionId,
        data.submissionUpdatedAt,
      );
      await onSubmitted();
    } catch (failure) {
      setError(
        studentMessage("reloadStatusBeforeTryingAgain", {
          error: getErrorMessage(normalizeApiError(failure)),
        }),
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function reloadState() {
    if (saving.current || submitting.current) {
      setError(studentMessage("savingOrSubmittingPleaseWaitBeforeReloading"));
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const fresh = await onSubmitted();
      const next = Object.fromEntries(
        fresh.answers.map((a) => [a.questionId, a.value]),
      );
      currentValues.current = next;
      setValues(next);
      draftVersion.current = fresh.draftUpdatedAt;
      setDirty(false);
      autoSavePaused.current = false;
      setSaveStatus(studentMessage("savedDraftLoaded"));
      setConfirmReload(false);
      setSubmissionConfirmed(Boolean(fresh.submissionId));
      setError("");
    } catch (failure) {
      setError(normalizeApiError(failure));
      setConfirmReload(false);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function refreshImages() {
    setRefreshingImages(true);
    try {
      await onSubmitted();
    } catch (failure) {
      setError(normalizeApiError(failure));
    } finally {
      setRefreshingImages(false);
    }
  }

  const backHref =
    data.submissionId && mode === "review"
      ? `/student/assignments/${data.assignmentId}/exercise`
      : slotPath || "/student/courses";
  const backLabel =
    data.submissionId && mode === "review"
      ? studentText("backToScoreSummary")
      : slotPath
        ? studentText("backToSlot")
        : studentText("myAssignments");

  const currentQuestionReview = question ? reviewMap.get(question.id) : null;

  return (
    <main className="mx-auto min-w-0 max-w-[1440px] space-y-5 pb-20 lg:pb-8">
      <ConfirmDialog
        open={confirmReload}
        title={studentText("reloadSavedAnswers")}
        description={studentText("unsavedAnswersInThisWindowWillBeReplaced")}
        confirmLabel={studentText("discardAnswersAndReload")}
        cancelLabel={studentText("keepWorking")}
        helpText=""
        busy={busy}
        onCancel={() => setConfirmReload(false)}
        onConfirm={() => void reloadState()}
      />
      <ConfirmDialog
        open={navigation.state === "blocked"}
        title={studentText("leaveTheExercise")}
        description={studentText("unsavedAnswersAndUnsentCommentsWillBeLost")}
        confirmLabel={studentText("leavePage")}
        cancelLabel={studentText("stay")}
        helpText=""
        busy={busy || commentPosting}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />

      {/* 1 · Clean Unified Header (matches AssignmentDetailPage & SessionWorkspacePage) */}
      <header className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
          <Link
            to={backHref}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg pr-2 font-medium text-ink-muted transition-colors hover:text-brand-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{backLabel}</span>
          </Link>
          {courseClassName && (
            <>
              <span aria-hidden="true" className="text-ink-subtle">
                ·
              </span>
              <span className="font-semibold text-ink">{courseClassName}</span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h1 className="break-words text-2xl font-bold tracking-tight text-ink">
              {data.title}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted sm:text-sm">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-ink-subtle" aria-hidden />
                {studentText("due2", { time: formatDateTime(data.deadline) })}
              </span>
              {!data.submissionId && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums font-medium text-ink">
                    {answered}/{data.questions.length}{" "}
                    {studentText("questions")}
                  </span>
                </>
              )}
            </p>
          </div>

          {/* Right Header Actions: Save & Submit (Do-Mode) OR Filter & Score (Review-Mode) */}
          {!data.submissionId ? (
            <div
              aria-label={studentText("exerciseActions")}
              className="flex min-w-0 flex-wrap items-center gap-2"
            >
              <p className="text-xs leading-5 text-ink-muted" role="status">
                <StudentNotice message={saveStatus} />
              </p>
              <Button
                size="sm"
                variant="secondary"
                icon={Save}
                className="h-9"
                disabled={closed || busy}
                onClick={() => void save()}
              >
                {studentText("saveDraft")}
              </Button>
              <Button
                size="sm"
                icon={Send}
                className="h-9"
                disabled={closed || busy || pendingImages.length > 0}
                onClick={() => setConfirm(true)}
              >
                {busy
                  ? studentText("submitting2")
                  : studentText("submitExercise")}
              </Button>
            </div>
          ) : mode === "review" ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {scoreVisible && review ? (
                <>
                  <div
                    role="group"
                    aria-label={studentText("questionList2")}
                    className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
                  >
                    <button
                      type="button"
                      onClick={() => setReviewFilter("all")}
                      aria-pressed={reviewFilter === "all"}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
                        reviewFilter === "all"
                          ? "bg-brand-600 text-white shadow-2xs"
                          : "text-ink-muted hover:text-ink",
                      )}
                    >
                      <ListChecks size={14} aria-hidden />
                      {studentText("allQuestionsFilter", {
                        count: data.questions.length,
                      })}
                    </button>
                    <button
                      type="button"
                      onClick={() => setReviewFilter("wrong")}
                      aria-pressed={reviewFilter === "wrong"}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-colors",
                        reviewFilter === "wrong"
                          ? "bg-rose-600 text-white shadow-2xs"
                          : "text-rose-700 hover:bg-rose-50",
                      )}
                    >
                      <XCircle size={14} aria-hidden />
                      {studentText("wrongAnswersFilter", {
                        count: wrongQuestions.length,
                      })}
                    </button>
                  </div>

                  {displayPossible > 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold tabular-nums text-brand-800">
                      <span>
                        {displayEarned} / {displayPossible} {studentText("pts")}
                      </span>
                      <span className="text-brand-700/80">
                        ({displayPercent}%)
                      </span>
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-semibold text-ink-muted">
                  {studentText("scoresAfterReturn")}
                </span>
              )}
            </div>
          ) : null}
        </div>
      </header>

      {/* 2 · Refined Result Summary Card (Clean, 4-theme native — zero gaudy gradient slab) */}
      {data.submissionId && mode === "summary" && (
        <section
          aria-label={studentText("evaluationResult")}
          className="mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-line bg-surface"
        >
          {(() => {
            const hidden = !scoreVisible;
            const loadingScore = !hidden && reviewQuery.isPending;
            const awaitingMentor =
              !hidden &&
              !loadingScore &&
              !hasOfficialScore &&
              (review?.earnedPoints == null ||
                (review.requiresManualGrading &&
                  autoGradedPossiblePoints === 0));
            const answeredCount = data.questions.filter((q) =>
              (values[q.id] ?? "").trim(),
            ).length;
            const submittedAt = review?.submittedAt ?? data.submissionUpdatedAt;
            const ringTone = hasOfficialScore
              ? "emerald"
              : review?.requiresManualGrading
                ? "amber"
                : "brand";

            return (
              <div className="space-y-6 p-6 sm:p-7">
                {/* Score & Status Hero Row */}
                <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
                    {hidden ? (
                      <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-surface-muted text-ink-muted">
                        <Lock size={28} aria-hidden />
                      </span>
                    ) : loadingScore || awaitingMentor ? (
                      <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white shadow-xs">
                        <CheckCircle2 size={30} aria-hidden />
                      </span>
                    ) : (
                      <ScoreRing percent={displayPercent} tone={ringTone} />
                    )}

                    <div className="space-y-1">
                      <span className="block text-xs font-bold uppercase tracking-wider text-ink-subtle">
                        {hidden
                          ? studentText("resultStatus")
                          : hasOfficialScore
                            ? studentText("resultOfficialScore")
                            : review?.requiresManualGrading
                              ? studentText("resultProvisionalScore")
                              : studentText("resultScore")}
                      </span>
                      <h2 className="text-xl font-bold text-ink">
                        {hidden
                          ? studentText("resultHiddenTitle")
                          : data.submissionStatus === "Returned"
                            ? studentText("gradeReturned2")
                            : studentText("resultSubmittedTitle")}
                      </h2>
                      {loadingScore ? (
                        <p className="text-sm text-ink-muted">
                          {studentText("loadingScoreSummary")}
                        </p>
                      ) : hidden ? (
                        <p className="max-w-md text-sm leading-relaxed text-ink-muted">
                          {studentText("resultHiddenBody")}
                        </p>
                      ) : awaitingMentor ? (
                        <p className="max-w-md text-sm leading-relaxed text-ink-muted">
                          {studentText("resultAwaitingMentorBody")}
                        </p>
                      ) : (
                        <p className="text-sm font-semibold tabular-nums text-ink">
                          <span className="text-2xl font-extrabold text-brand-700">
                            {displayEarned}
                          </span>{" "}
                          <span className="text-ink-muted">
                            / {displayPossible} {studentText("pts")}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Breakdown pills */}
                  {!hidden && !loadingScore && !awaitingMentor && review && (
                    <div className="flex flex-wrap justify-center gap-2 text-xs font-semibold sm:justify-end">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 tabular-nums text-emerald-800">
                        {studentText("resultCorrect", { count: correctCount })}
                      </span>
                      <span className="rounded-full bg-rose-50 px-3 py-1 tabular-nums text-rose-800">
                        {studentText("resultIncorrect", {
                          count: wrongQuestions.length,
                        })}
                      </span>
                      {!hasOfficialScore &&
                        review.requiresManualGrading &&
                        manualPendingCount > 0 && (
                          <span className="rounded-full bg-amber-50 px-3 py-1 tabular-nums text-amber-800">
                            {studentText("resultPendingCount", {
                              count: manualPendingCount,
                            })}
                          </span>
                        )}
                    </div>
                  )}
                </div>

                {reviewQuery.isError && !hidden && (
                  <ErrorState
                    error={{
                      ...normalizeApiError(reviewQuery.error),
                      message:
                        normalizeApiError(reviewQuery.error).message ||
                        studentText("scoreLoadFailed"),
                    }}
                    onRetry={() => void reviewQuery.refetch()}
                  />
                )}

                {/* Concise 3-metric metadata strip */}
                <dl className="grid gap-3 text-sm sm:grid-cols-3">
                  <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
                    <dt className="text-xs text-ink-muted">
                      {studentText("resultSubmittedAt")}
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums text-ink">
                      {submittedAt ? formatDateTime(submittedAt) : "—"}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
                    <dt className="text-xs text-ink-muted">
                      {studentText("resultAnswered")}
                    </dt>
                    <dd className="mt-1 font-semibold tabular-nums text-ink">
                      {studentText("resultAnsweredValue", {
                        answered: answeredCount,
                        total: data.questions.length,
                      })}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-line bg-surface-muted/50 px-4 py-3">
                    <dt className="text-xs text-ink-muted">
                      {studentText("resultStatus")}
                    </dt>
                    <dd className="mt-1 font-semibold text-ink">
                      {data.submissionStatus === "Returned"
                        ? studentText("gradeReturned2")
                        : data.submissionStatus === "Graded"
                          ? studentText("gradedAwaitingRelease")
                          : studentText("submittedStatus")}
                    </dd>
                  </div>
                </dl>

                {hasOfficialScore && review?.mentorFeedback && (
                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/45 px-4 py-3.5 text-sm text-ink">
                    <span className="block text-xs font-bold uppercase tracking-wider text-emerald-700">
                      {studentText("mentorFeedback")}
                    </span>
                    <p className="mt-1.5 whitespace-pre-wrap leading-relaxed">
                      {review.mentorFeedback}
                    </p>
                  </div>
                )}

                {/* Clean single action bar (no duplicate Back to slot button) */}
                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
                  {data.canWithdraw &&
                    now + serverOffset < Date.parse(data.deadline) && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => setConfirmWithdraw(true)}
                      >
                        {studentText("withdrawToEdit")}
                      </Button>
                    )}
                  {data.submissionStatus === "Returned" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Award}
                      onClick={() =>
                        navigate(`/student/grades/${data.assignmentId}`)
                      }
                    >
                      {studentText("viewMentorFeedback")}
                    </Button>
                  )}
                  {scoreVisible && (
                    <Button
                      size="sm"
                      icon={Eye}
                      onClick={() =>
                        navigate(
                          `/student/assignments/${data.assignmentId}/exercise/review`,
                        )
                      }
                    >
                      {studentText("resultReview")}
                    </Button>
                  )}
                </div>
              </div>
            );
          })()}
        </section>
      )}

      {/* Alerts */}
      {closed && !data.submissionId && !submissionConfirmed && (
        <p
          role="alert"
          className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-sm font-medium text-amber-900"
        >
          {studentText("thisAssignmentIsClosedOnlyTheTeacherCan")}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <StudentNotice message={error} />
          <button
            type="button"
            className="ml-2 font-semibold underline"
            disabled={busy}
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadState()
            }
          >
            {studentText("reloadStatus")}
          </button>
        </p>
      )}

      {/* 3 · Incorrect-Only Review List */}
      {data.submissionId &&
        mode === "review" &&
        scoreVisible &&
        reviewFilter === "wrong" && (
          <div className="space-y-4">
            {wrongQuestions.length === 0 ? (
              <div className="space-y-3 rounded-2xl border border-emerald-200/80 bg-surface p-8 text-center">
                <CheckCircle2
                  size={32}
                  className="mx-auto text-emerald-600"
                  aria-hidden
                />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-ink">
                    {studentText("noWrongAnswersTitle")}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {studentText("noWrongAnswersDesc")}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setReviewFilter("all")}
                >
                  {studentText("viewFullQuestionsBtn")}
                </Button>
              </div>
            ) : (
              wrongQuestions.map((wrongQ) => {
                const questionNumber = data.questions.indexOf(wrongQ) + 1;
                return (
                  <div key={wrongQ.id} className="space-y-3">
                    <div className="flex items-center justify-between px-1">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-800">
                        <XCircle size={14} aria-hidden />
                        {studentText("wrongAnswerCardTitle", {
                          number: questionNumber,
                        })}
                      </span>
                      <span className="text-xs font-semibold tabular-nums text-ink-muted">
                        0 / {wrongQ.points}{" "}
                        {studentText("pointUnit", { count: wrongQ.points })}
                      </span>
                    </div>
                    {wrongQ.hasAudio && (
                      <ExerciseAudioPlayer
                        key={`audio-wrong-${wrongQ.id}`}
                        assignmentId={data.assignmentId}
                        questionId={wrongQ.id}
                      />
                    )}
                    <AnswerQuestion
                      {...wrongQ}
                      number={questionNumber}
                      multiline={wrongQ.kind === "Essay"}
                      fillBlank={wrongQ.kind === "FillBlank"}
                      multipleChoice={wrongQ.kind === "MultipleChoice"}
                      imageUrl={data.imageUrls[wrongQ.id]}
                      value={values[wrongQ.id] ?? ""}
                      onChange={() => undefined}
                      disabled={true}
                      practiceMode={true}
                      showAnswerKey={scoreVisible}
                      acceptedAnswers={wrongQ.acceptedAnswers}
                      hideOptionResultNote={
                        reviewing && scoreVisible && reviewMap.has(wrongQ.id)
                      }
                      reviewIsCorrect={false}
                    />
                    <PostSubmissionFeedback
                      submissionId={data.submissionId!}
                      currentQuestionId={wrongQ.id}
                      review={review}
                      aiFeedback={aiFeedback}
                      hideOverviewBanner={true}
                      pollExhausted={pollExhausted}
                      hasQuestionExplanation={Boolean(
                        wrongQ.explanation?.trim() && scoreVisible,
                      )}
                    />
                  </div>
                );
              })
            )}
          </div>
        )}

      {/* 4 · Ergonomic Split Question Workspace (Navigator left · Focused Question + Bottom Prev/Next right) */}
      {(!data.submissionId ||
        (mode === "review" && (!scoreVisible || reviewFilter === "all"))) && (
        <div className="grid items-start gap-5 lg:grid-cols-[296px_minmax(0,1fr)]">
          {/* Left Sticky Question Map */}
          <aside
            id="exercise-controls"
            className="order-1 min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-4 lg:sticky lg:top-20"
          >
            {pendingImages.length > 0 && (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-xs text-ink"
              >
                <p>{studentText("openEachQuestionToViewItsImagesBefore")}</p>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      selectQuestion(
                        data.questions.findIndex(
                          (q) => q.id === pendingImages[0],
                        ),
                      )
                    }
                  >
                    {studentText("viewNextImage")}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={refreshingImages}
                    onClick={() => void refreshImages()}
                  >
                    {refreshingImages
                      ? studentText("reloading")
                      : studentText("reloadImages")}
                  </Button>
                </div>
              </div>
            )}

            {/* Mobile toggle */}
            <button
              type="button"
              aria-expanded={showQuestionList}
              aria-controls="exercise-question-list"
              onClick={() => setShowQuestionList((shown) => !shown)}
              className="flex w-full items-center justify-between text-sm font-semibold text-ink lg:hidden"
            >
              <span>
                {studentText("questionList")} {selected + 1}/
                {data.questions.length}
              </span>
              <ChevronDown
                size={18}
                className={cn(
                  "transition-transform text-ink-muted",
                  showQuestionList && "rotate-180",
                )}
              />
            </button>

            <div
              id="exercise-question-list"
              className={cn(
                "space-y-4",
                showQuestionList ? "block" : "hidden",
                "lg:block",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink-subtle">
                  {studentText("questionList2")}
                </h2>
                {!reviewing ? (
                  <span className="text-xs font-semibold tabular-nums text-ink">
                    {answered}/{data.questions.length}
                  </span>
                ) : (
                  <span className="text-xs font-semibold tabular-nums text-ink-muted">
                    {selected + 1}/{data.questions.length}
                  </span>
                )}
              </div>

              {!reviewing && (
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all duration-300"
                      style={{ width: `${answerPercent}%` }}
                    />
                  </div>
                  {starredCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                      <Star
                        size={12}
                        className="fill-amber-400 text-amber-500"
                      />
                      {starredCount} {studentText("review2")}
                    </span>
                  )}
                </div>
              )}

              <nav
                aria-label={studentText("questionNavigation")}
                className="scrollbar-hover grid max-h-60 grid-cols-5 gap-2 overflow-y-auto p-0.5 sm:grid-cols-6 lg:max-h-[380px] lg:grid-cols-5"
              >
                {data.questions.map((q, index) => {
                  const isAnswered = Boolean(values[q.id]?.trim());
                  const isCurrent = selected === index;
                  const isStarred = Boolean(starred[q.id]);
                  const qReview = reviewMap.get(q.id);

                  let buttonClass =
                    "border-line bg-surface text-ink hover:border-brand-300 hover:bg-surface-hover";
                  let statusBadge = null;

                  if (submissionId && qReview && scoreVisible) {
                    if (qReview.isCorrect === true) {
                      buttonClass = isCurrent
                        ? "border-emerald-700 bg-emerald-600 text-white font-bold shadow-xs"
                        : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 font-semibold";
                      statusBadge = (
                        <Check
                          className={cn(
                            "h-3 w-3 shrink-0 stroke-[2.75]",
                            isCurrent ? "text-white" : "text-emerald-600",
                          )}
                          aria-hidden="true"
                        />
                      );
                    } else if (qReview.isCorrect === false) {
                      buttonClass = isCurrent
                        ? "border-rose-700 bg-rose-600 text-white font-bold shadow-xs"
                        : "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 font-semibold";
                      statusBadge = (
                        <X
                          className={cn(
                            "h-3 w-3 shrink-0 stroke-[2.75]",
                            isCurrent ? "text-white" : "text-rose-600",
                          )}
                          aria-hidden="true"
                        />
                      );
                    } else {
                      buttonClass = isCurrent
                        ? "border-sky-700 bg-sky-600 text-white font-bold shadow-xs"
                        : "border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100 font-semibold";
                      statusBadge = (
                        <Clock
                          className={cn(
                            "h-3 w-3 shrink-0",
                            isCurrent ? "text-white" : "text-sky-600",
                          )}
                          aria-hidden="true"
                        />
                      );
                    }
                  } else {
                    if (isCurrent) {
                      buttonClass =
                        "border-brand-600 bg-brand-600 text-white font-bold shadow-xs";
                    } else if (isStarred) {
                      buttonClass =
                        "border-amber-400 bg-amber-50 text-amber-900 font-bold";
                    } else if (isAnswered) {
                      buttonClass =
                        "border-emerald-300 bg-emerald-50 text-emerald-900 font-semibold";
                    }
                    if (isAnswered && !isCurrent) {
                      statusBadge = (
                        <Check
                          className="h-3 w-3 shrink-0 stroke-[2.75] text-emerald-600"
                          aria-hidden="true"
                        />
                      );
                    }
                  }

                  return (
                    <button
                      type="button"
                      key={q.id}
                      aria-label={studentText("goToQuestion", {
                        question: index + 1,
                        review: isStarred ? studentText("markedForReview") : "",
                        answered: isAnswered
                          ? studentText("answered3")
                          : studentText("unanswered"),
                      })}
                      aria-current={isCurrent ? "step" : undefined}
                      onClick={() => selectQuestion(index)}
                      className={cn(
                        "relative flex h-10 cursor-pointer items-center justify-center gap-1 rounded-xl border text-xs tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                        buttonClass,
                      )}
                    >
                      {isStarred && (
                        <Star
                          size={11}
                          className={cn(
                            "shrink-0",
                            isCurrent
                              ? "fill-amber-300 text-amber-300"
                              : "fill-amber-400 text-amber-500",
                          )}
                          aria-hidden="true"
                        />
                      )}
                      <span>{index + 1}</span>
                      {statusBadge}
                    </button>
                  );
                })}
              </nav>

              {/* 100% Localized Legend with crisp icons (zero raw emojis, zero hardcoded English) */}
              {submissionId ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-3 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"
                      aria-hidden="true"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    {studentText("exerciseLegendCorrect")}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-white"
                      aria-hidden="true"
                    >
                      <X className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    {studentText("exerciseLegendIncorrect")}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-white"
                      aria-hidden="true"
                    >
                      <Clock className="h-2.5 w-2.5" />
                    </span>
                    {studentText("exerciseLegendPending")}
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-line pt-3 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-3 w-3 rounded bg-brand-600"
                      aria-hidden="true"
                    />
                    {studentText("exerciseLegendCurrent")}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white"
                      aria-hidden="true"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                    {studentText("exerciseLegendAnswered")}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Star
                      size={12}
                      className="fill-amber-400 text-amber-500"
                      aria-hidden="true"
                    />
                    {studentText("exerciseLegendReview")}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-3 w-3 rounded border border-line-dark bg-surface"
                      aria-hidden="true"
                    />
                    {studentText("exerciseLegendUnanswered")}
                  </span>
                </div>
              )}

              {data.instructions && (
                <details className="rounded-xl border border-line bg-surface-muted/45 p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-ink">
                    {studentText("instructions")}
                  </summary>
                  <p className="mt-2 whitespace-pre-wrap leading-relaxed text-ink-muted">
                    {data.instructions}
                  </p>
                </details>
              )}

              {!reviewing && (
                <p className="text-xs leading-relaxed text-ink-muted">
                  {studentText("submitBeforeTheDeadlineSavingIsNotSubmitting")}
                </p>
              )}
            </div>
          </aside>

          {/* Right Focused Question Panel */}
          <section
            ref={questionPanel}
            aria-label={studentText("currentQuestion")}
            className="order-2 min-w-0 scroll-mt-24 space-y-4"
          >
            {/* Question Context Strip (Question Number, Points, Hint, Star/Result) */}
            {question && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 sm:px-5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex h-7 items-center rounded-lg bg-brand-50 px-2.5 text-xs font-bold tabular-nums text-brand-700">
                    {studentText("question")} {selected + 1} /{" "}
                    {data.questions.length}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-ink-muted">
                    {question.points}{" "}
                    {studentText("pointUnit", { count: question.points })}
                  </span>
                  {!reviewing && (
                    <span className="text-xs text-ink-muted">
                      ·{" "}
                      {question.options.length
                        ? question.kind === "MultipleChoice"
                          ? studentText("chooseAllAnswersThatApply")
                          : studentText("chooseOneAnswer")
                        : studentText("writeYourAnswer")}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!reviewing ? (
                    <button
                      type="button"
                      onClick={() => toggleStar(question.id)}
                      className={cn(
                        "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition-colors",
                        starred[question.id]
                          ? "border-amber-400 bg-amber-50 text-amber-900"
                          : "border-line bg-surface text-ink-muted hover:border-amber-300 hover:text-amber-800",
                      )}
                      title={
                        starred[question.id]
                          ? studentText("removeReviewBookmark")
                          : studentText("markQuestionForReview")
                      }
                      aria-pressed={Boolean(starred[question.id])}
                    >
                      <Star
                        size={14}
                        className={cn(
                          starred[question.id]
                            ? "fill-amber-400 text-amber-500"
                            : "text-ink-subtle",
                        )}
                      />
                      <span>
                        {starred[question.id]
                          ? studentText("markedForReview2")
                          : studentText("markForReview")}
                      </span>
                    </button>
                  ) : scoreVisible && currentQuestionReview ? (
                    currentQuestionReview.isCorrect === true ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                        {studentText("exerciseLegendCorrect")}
                      </span>
                    ) : currentQuestionReview.isCorrect === false ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
                        <XCircle className="h-3.5 w-3.5" aria-hidden />
                        {studentText("exerciseLegendIncorrect")}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-bold text-sky-700">
                        <Clock className="h-3.5 w-3.5" aria-hidden />
                        {studentText("exerciseLegendPending")}
                      </span>
                    )
                  ) : null}
                </div>
              </div>
            )}

            {submissionId &&
              feedbackVisible &&
              (aiFeedback?.generationStatus === "Pending" ||
                aiFeedback?.generationStatus === "Processing") && (
                <div
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs",
                    pollExhausted
                      ? "border-amber-200 bg-amber-50 text-amber-800"
                      : "border-sky-200 bg-sky-50 text-sky-800",
                  )}
                >
                  {pollExhausted ? (
                    <>
                      <AlertTriangle
                        size={13}
                        className="shrink-0 text-amber-600"
                      />
                      <span>
                        {studentText("exerciseAiTakingLongerRefresh")}
                      </span>
                    </>
                  ) : (
                    <>
                      <DolphinSpinner
                        size={13}
                        className="shrink-0 text-sky-600"
                      />
                      <span>{studentText("exerciseAiAnalyzing")}</span>
                    </>
                  )}
                </div>
              )}

            {question?.hasAudio && (
              <ExerciseAudioPlayer
                key={`audio-${question.id}`}
                assignmentId={data.assignmentId}
                questionId={question.id}
              />
            )}

            {question && (
              <AnswerQuestion
                key={question.id}
                {...question}
                number={data.questions.indexOf(question) + 1}
                contextLabel={(() => {
                  if (!question.context.trim()) return undefined;
                  const numbers = data.questions
                    .map((q, index) =>
                      q.context === question.context ? index + 1 : 0,
                    )
                    .filter(Boolean);
                  return numbers.length > 1
                    ? studentText("exercisePassageFor", {
                        from: numbers[0],
                        to: numbers[numbers.length - 1],
                      })
                    : undefined;
                })()}
                multiline={question.kind === "Essay"}
                fillBlank={question.kind === "FillBlank"}
                multipleChoice={question.kind === "MultipleChoice"}
                imageUrl={data.imageUrls[question.id]}
                onImageLoad={() =>
                  setLoadedImages((images) => ({
                    ...images,
                    [question.id]: data.imageUrls[question.id],
                  }))
                }
                onImageError={() =>
                  setLoadedImages((images) => ({
                    ...images,
                    [question.id]: "",
                  }))
                }
                onRetryImage={refreshImages}
                value={values[question.id] ?? ""}
                onChange={(value) => change(question.id, value)}
                disabled={closed || busy}
                practiceMode={Boolean(
                  data.submissionId || submissionConfirmed || closed,
                )}
                showAnswerKey={
                  Boolean(data.submissionId || submissionConfirmed || closed) &&
                  scoreVisible
                }
                acceptedAnswers={question.acceptedAnswers}
                hideOptionResultNote={
                  reviewing && scoreVisible && reviewMap.has(question.id)
                }
                reviewIsCorrect={
                  reviewing && scoreVisible
                    ? (reviewMap.get(question.id)?.isCorrect ?? null)
                    : null
                }
              />
            )}

            {question && Boolean(data.submissionId) && (
              <PostSubmissionFeedback
                submissionId={data.submissionId!}
                currentQuestionId={question.id}
                review={review}
                aiFeedback={aiFeedback}
                hideOverviewBanner={true}
                pollExhausted={pollExhausted}
                hasQuestionExplanation={Boolean(
                  question.explanation?.trim() && scoreVisible,
                )}
              />
            )}

            {/* Ergonomic Bottom Navigation Bar right below the question */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 sm:px-5">
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowLeft}
                aria-label={studentText("previousQuestion")}
                disabled={selected === 0}
                onClick={() => selectQuestion(selected - 1)}
              >
                {studentText("previous")}
              </Button>
              <span className="text-xs font-semibold tabular-nums text-ink-muted">
                {selected + 1} / {data.questions.length}
              </span>
              {selected < data.questions.length - 1 ? (
                <Button
                  size="sm"
                  variant="secondary"
                  trailingIcon={<ArrowRight size={16} aria-hidden="true" />}
                  aria-label={studentText("nextQuestion")}
                  onClick={() => selectQuestion(selected + 1)}
                >
                  {studentText("next")}
                </Button>
              ) : !data.submissionId && !closed ? (
                <Button
                  size="sm"
                  icon={Send}
                  disabled={busy || pendingImages.length > 0}
                  onClick={() => setConfirm(true)}
                >
                  {studentText("submitExercise")}
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="secondary"
                  trailingIcon={<ArrowRight size={16} aria-hidden="true" />}
                  aria-label={studentText("nextQuestion")}
                  disabled
                >
                  {studentText("next")}
                </Button>
              )}
            </div>
          </section>
        </div>
      )}

      {data.submissionStatus === "Returned" && data.submissionId && (
        <SubmissionComments
          key={data.submissionId}
          submissionId={data.submissionId}
          onDirtyChange={setCommentDirty}
          onBusyChange={setCommentPosting}
        />
      )}

      <ConfirmDialog
        open={confirmWithdraw}
        cancelLabel={studentText("cancel")}
        helpText=""
        title={studentText("withdrawToEditAndResubmit")}
        description={studentText("yourAnswersWillBeRestoredToADraft")}
        confirmLabel={studentText("withdrawToEdit")}
        onConfirm={() => void withdraw()}
        onCancel={() => setConfirmWithdraw(false)}
      />
      <ConfirmDialog
        open={confirm}
        cancelLabel={studentText("continueWorking")}
        helpText=""
        tone="primary"
        title={studentText("confirmSubmission")}
        description={studentText(
          "youHaveAnsweredQuestionsRemainUnansweredYouCannot",
          {
            answered: answered,
            total: data.questions.length,
            remaining: data.questions.length - answered,
          },
        )}
        confirmLabel={studentText("confirmSubmission2")}
        onConfirm={() => void submit()}
        onCancel={() => setConfirm(false)}
      />
    </main>
  );
}
