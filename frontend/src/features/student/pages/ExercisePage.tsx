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
  CheckCircle2,
  ChevronDown,
  Eye,
  ListChecks,
  Lock,
  Save,
  Send,
  Star,
  XCircle,
} from "lucide-react";
import { Button, buttonClassName } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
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
  const queryClient = useQueryClient();
  const context = useQuery({
    queryKey: ["student-assignment-context", id],
    queryFn: ({ signal }) =>
      assignmentsApi.list({ assignmentId: id, pageSize: 1 }, { signal }),
  });
  const assignment = context.data?.items.find((item) => item.id === id);
  const slotPath = assignment?.sessionId
    ? `${studentSlotPath(assignment.classId, assignment.sessionId)}?tab=tasks`
    : assignment
      ? `/student/classes/${assignment.classId}?tab=tasks`
      : undefined;
  const query = useQuery({
    queryKey: ["student-exercise", id],
    queryFn: ({ signal }) => exercisesApi.student(id, signal),
    refetchOnMount: "always",
  });
  if (query.isPending)
    return <LoadingState label={studentText("loadingExercise")} />;
  if (!query.data)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  // The review is only open once the score is (same rule as the server): while it is hidden the
  // student stays on the summary, which says the results come after the mentor returns the work.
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
      assignmentMaxScore={assignment?.maxScore}
      slotPath={slotPath}
      onSubmitted={async () => {
        await queryClient.invalidateQueries({
          queryKey: ["student-assignment-context", id],
        });
        await queryClient.invalidateQueries({
          queryKey: ["submission-exercise-review"],
        });
        const result = await query.refetch({ throwOnError: true });
        return result.data!;
      }}
    />
  );
}

function ExerciseForm({
  data,
  mode,
  assignmentMaxScore,
  onSubmitted,
  slotPath,
}: {
  data: StudentExercise;
  mode: "summary" | "review";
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
    refetchOnMount: "always",
  });
  const review = reviewQuery.data;

  // F-26: Single source of polling with hard cap at 20 attempts (~60s), resets when submissionId changes
  const { data: aiFeedback } = useQuery<SubmissionAiFeedback>({
    queryKey: ["submission-ai-feedback", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getAiFeedback(submissionId!, signal),
    enabled: Boolean(submissionId),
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

  // After submitting, the page is a read-only review: answering aids are hidden.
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
  return (
    <div className="space-y-6">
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
      <Link
        to={
          data.submissionId && mode === "review"
            ? `/student/assignments/${data.assignmentId}/exercise`
            : slotPath || "/student/courses"
        }
        className={buttonClassName({
          variant: "outline",
          size: "sm",
          className: "self-start bg-white",
        })}
      >
        <ArrowLeft size={16} />{" "}
        {data.submissionId && mode === "review"
          ? studentText("backToScoreSummary")
          : slotPath
            ? studentText("backToSlot")
            : studentText("myAssignments")}
      </Link>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 [&_h1]:break-words [&_h1]:[overflow-wrap:anywhere]">
          <header>
            <h1 className="break-words text-xl font-bold text-[var(--blue-950)]">
              {data.title}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {studentText("due2", { time: formatDateTime(data.deadline) })}
            </p>
          </header>
        </div>
        {!data.submissionId && (
          <div
            aria-label={studentText("exerciseActions")}
            className="flex min-w-0 flex-wrap items-center gap-2 lg:max-w-sm lg:justify-end"
          >
            <p className="text-xs leading-5 text-ink-muted" role="status">
              <StudentNotice message={saveStatus} />
            </p>
            <Button
              variant="secondary"
              icon={Save}
              className="min-h-10"
              disabled={closed || busy}
              onClick={() => void save()}
            >
              {studentText("saveDraft")}
            </Button>
            <Button
              icon={Send}
              className="min-h-10"
              disabled={closed || busy || pendingImages.length > 0}
              onClick={() => setConfirm(true)}
            >
              {busy
                ? studentText("submitting2")
                : studentText("submitExercise")}
            </Button>
          </div>
        )}
      </div>
      {data.submissionId && mode === "summary" && (
        // Result screen right after submitting: the score when the mentor allows it, otherwise a
        // clear notice that this exercise does not show scores, with the submission details.
        <section
          aria-label={studentText("evaluationResult")}
          className="mx-auto w-full max-w-2xl overflow-hidden rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]"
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
            const tone = hidden
              ? "from-slate-700 to-slate-900"
              : hasOfficialScore || !review?.requiresManualGrading
                ? "from-brand-600 to-brand-800"
                : "from-amber-500 to-amber-700";
            const answeredCount = data.questions.filter((q) =>
              (values[q.id] ?? "").trim(),
            ).length;
            const submittedAt = review?.submittedAt ?? data.submissionUpdatedAt;
            return (
              <>
                <div
                  className={`bg-gradient-to-br ${tone} px-6 py-7 text-center text-white sm:px-8`}
                >
                  <span className="mx-auto grid size-14 place-items-center rounded-full bg-white/15 ring-4 ring-white/10">
                    {hidden ? (
                      <Lock size={26} aria-hidden />
                    ) : (
                      <CheckCircle2 size={28} aria-hidden />
                    )}
                  </span>
                  <h2 className="mt-4 text-xl font-bold sm:text-2xl">
                    {hidden
                      ? studentText("resultHiddenTitle")
                      : data.submissionStatus === "Returned"
                        ? studentText("gradeReturned2")
                        : studentText("resultSubmittedTitle")}
                  </h2>
                  {loadingScore ? (
                    <p className="mt-3 text-sm text-white/80">
                      {studentText("loadingScoreSummary")}
                    </p>
                  ) : hidden ? (
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/85 text-pretty">
                      {studentText("resultHiddenBody")}
                    </p>
                  ) : awaitingMentor ? (
                    <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-white/85 text-pretty">
                      {studentText("resultAwaitingMentorBody")}
                    </p>
                  ) : (
                    <div className="mt-4">
                      <span className="block text-xs font-semibold uppercase tracking-wider text-white/75">
                        {hasOfficialScore
                          ? studentText("resultOfficialScore")
                          : review?.requiresManualGrading
                            ? studentText("resultProvisionalScore")
                            : studentText("resultScore")}
                      </span>
                      <strong className="mt-1 block text-5xl font-extrabold tabular-nums">
                        {displayEarned}
                        <span className="text-2xl font-bold text-white/70">
                          {" "}
                          / {displayPossible}
                        </span>
                      </strong>
                      {displayPossible > 0 && (
                        <span className="mt-2 inline-block rounded-full bg-white/15 px-3 py-1 text-sm font-bold tabular-nums">
                          {displayPercent}%
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-5 px-6 py-6 sm:px-8">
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
                  {!hidden && !loadingScore && !awaitingMentor && review && (
                    <div className="flex flex-wrap justify-center gap-2 text-xs font-semibold">
                      <span className="rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">
                        {studentText("resultCorrect", { count: correctCount })}
                      </span>
                      <span className="rounded-full bg-rose-50 px-3 py-1 text-rose-800">
                        {studentText("resultIncorrect", {
                          count: wrongQuestions.length,
                        })}
                      </span>
                      {!hasOfficialScore &&
                        review.requiresManualGrading &&
                        manualPendingCount > 0 && (
                          <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">
                            {studentText("resultPendingCount", {
                              count: manualPendingCount,
                            })}
                          </span>
                        )}
                    </div>
                  )}

                  <dl className="grid gap-3 text-sm sm:grid-cols-3">
                    <div className="rounded-xl bg-surface-2 px-4 py-3">
                      <dt className="text-xs text-ink-muted">
                        {studentText("resultSubmittedAt")}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                        {submittedAt ? formatDateTime(submittedAt) : "—"}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-surface-2 px-4 py-3">
                      <dt className="text-xs text-ink-muted">
                        {studentText("resultAnswered")}
                      </dt>
                      <dd className="mt-0.5 font-semibold tabular-nums text-ink">
                        {studentText("resultAnsweredValue", {
                          answered: answeredCount,
                          total: data.questions.length,
                        })}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-surface-2 px-4 py-3">
                      <dt className="text-xs text-ink-muted">
                        {studentText("resultStatus")}
                      </dt>
                      <dd className="mt-0.5 font-semibold text-ink">
                        {data.submissionStatus === "Returned"
                          ? studentText("gradeReturned2")
                          : data.submissionStatus === "Graded"
                            ? studentText("gradedAwaitingRelease")
                            : studentText("submittedStatus")}
                      </dd>
                    </div>
                  </dl>

                  {hasOfficialScore && review?.mentorFeedback && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-950">
                      <span className="block text-xs font-semibold text-emerald-800">
                        {studentText("mentorFeedback")}
                      </span>
                      <p className="mt-1 whitespace-pre-wrap leading-relaxed">
                        {review.mentorFeedback}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2 border-t border-line pt-5">
                    {scoreVisible && (
                      <Button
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
                    {data.submissionStatus === "Returned" && (
                      <Button
                        variant="secondary"
                        icon={Award}
                        onClick={() =>
                          navigate(`/student/grades/${data.assignmentId}`)
                        }
                      >
                        {studentText("viewMentorFeedback")}
                      </Button>
                    )}
                    {data.canWithdraw &&
                      now + serverOffset < Date.parse(data.deadline) && (
                        <Button
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setConfirmWithdraw(true)}
                        >
                          {studentText("withdrawToEdit")}
                        </Button>
                      )}
                    <Button
                      variant="ghost"
                      onClick={() => navigate(slotPath || "/student/courses")}
                    >
                      {slotPath
                        ? studentText("backToSlot")
                        : studentText("resultBackToList")}
                    </Button>
                  </div>
                </div>
              </>
            );
          })()}
        </section>
      )}
      {closed && !data.submissionId && !submissionConfirmed && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          {studentText("thisAssignmentIsClosedOnlyTheTeacherCan")}
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          <StudentNotice message={error} />
          <button
            type="button"
            className="ml-2 underline"
            disabled={busy}
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadState()
            }
          >
            {studentText("reloadStatus")}
          </button>
        </p>
      )}
      {data.submissionId && mode === "review" && (
        <div className="rounded-2xl border border-line bg-surface p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {scoreVisible && review ? (
              <>
                <button
                  type="button"
                  onClick={() => setReviewFilter("all")}
                  aria-pressed={reviewFilter === "all"}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer",
                    reviewFilter === "all"
                      ? "border-brand-600 bg-brand-600 text-white shadow-2xs"
                      : "border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink",
                  )}
                >
                  <ListChecks size={14} />
                  {studentText("allQuestionsFilter", {
                    count: data.questions.length,
                  })}
                </button>
                <button
                  type="button"
                  onClick={() => setReviewFilter("wrong")}
                  aria-pressed={reviewFilter === "wrong"}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer",
                    reviewFilter === "wrong"
                      ? "border-rose-600 bg-rose-600 text-white shadow-2xs"
                      : "border-line bg-surface text-rose-700 hover:bg-rose-50",
                  )}
                >
                  <XCircle size={14} />
                  {studentText("wrongAnswersFilter", {
                    count: wrongQuestions.length,
                  })}
                </button>
              </>
            ) : (
              <span className="text-xs font-semibold text-ink-muted">
                {studentText("scoresAfterReturn")}
              </span>
            )}
          </div>

          {scoreVisible && review && displayPossible > 0 && (
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="text-ink-muted">
                {hasOfficialScore
                  ? studentText("officialScoreLabel")
                  : review.requiresManualGrading
                    ? studentText("autoGradedScoreLabel")
                    : studentText("submissionScoreLabel")}
              </span>
              <span className="rounded-lg border border-brand-200 bg-brand-50 px-2.5 py-1 text-brand-900 tabular-nums">
                {displayEarned} / {displayPossible} pts ({displayPercent}%)
              </span>
            </div>
          )}
        </div>
      )}
      {data.submissionId &&
        mode === "review" &&
        scoreVisible &&
        reviewFilter === "wrong" && (
          <div className="space-y-4">
            {wrongQuestions.length === 0 ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center space-y-3">
                <CheckCircle2 size={32} className="mx-auto text-emerald-600" />
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-emerald-950">
                    {studentText("noWrongAnswersTitle")}
                  </h2>
                  <p className="text-xs text-emerald-900">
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
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-bold text-rose-800">
                        <XCircle size={14} />
                        {studentText("wrongAnswerCardTitle", {
                          number: questionNumber,
                        })}
                      </span>
                      <span className="text-xs font-semibold text-ink-muted">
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
      {(!data.submissionId ||
        (mode === "review" && (!scoreVisible || reviewFilter === "all"))) && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
          <aside
            id="exercise-controls"
            className="order-1 min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4 lg:sticky lg:top-24 lg:p-5"
          >
            {pendingImages.length > 0 && (
              <div
                role="alert"
                className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm"
              >
                <p>{studentText("openEachQuestionToViewItsImagesBefore")}</p>
                <Button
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
                  variant="secondary"
                  disabled={refreshingImages}
                  onClick={() => void refreshImages()}
                >
                  {refreshingImages
                    ? studentText("reloading")
                    : studentText("reloadImages")}
                </Button>
              </div>
            )}
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold">
                  {studentText("question")} {selected + 1} /{" "}
                  {data.questions.length}
                </h2>
                {/* The single place for the question's number, points and answer hint. */}
                <p className="text-sm text-ink-muted">
                  {question
                    ? `${question.points} ${studentText("pointUnit", { count: question.points })}`
                    : null}
                  {!reviewing && question
                    ? ` · ${
                        question.options.length
                          ? question.kind === "MultipleChoice"
                            ? studentText("chooseAllAnswersThatApply")
                            : studentText("chooseOneAnswer")
                          : studentText("writeYourAnswer")
                      }`
                    : null}
                </p>
              </div>
              {question && !reviewing && (
                <button
                  type="button"
                  onClick={() => toggleStar(question.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer",
                    starred[question.id]
                      ? "border-amber-400 bg-amber-50 text-amber-900 shadow-xs"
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
                    size={15}
                    className={cn(
                      "transition-colors",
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
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                variant="secondary"
                icon={ArrowLeft}
                aria-label={studentText("previousQuestion")}
                disabled={selected === 0}
                onClick={() => selectQuestion(selected - 1)}
              >
                {studentText("previous")}
              </Button>
              <Button
                variant="secondary"
                icon={ArrowRight}
                aria-label={studentText("nextQuestion")}
                disabled={selected >= data.questions.length - 1}
                onClick={() => selectQuestion(selected + 1)}
              >
                {studentText("next")}
              </Button>
            </div>
            <button
              type="button"
              aria-expanded={showQuestionList}
              aria-controls="exercise-question-list"
              onClick={() => setShowQuestionList((shown) => !shown)}
              className="flex w-full items-center justify-between border-t border-line pt-3 text-sm font-semibold lg:hidden"
            >
              <span>
                {studentText("questionList")} {answered}/{data.questions.length}{" "}
                {studentText("answered")}
              </span>
              <ChevronDown
                size={18}
                className={cn(
                  "transition-transform",
                  showQuestionList && "rotate-180",
                )}
              />
            </button>
            <div
              id="exercise-question-list"
              className={cn(
                "space-y-3",
                showQuestionList ? "block" : "hidden",
                "lg:block",
              )}
            >
              <p className="hidden border-t border-line pt-4 text-sm font-semibold lg:block">
                {studentText("questionList2")}
              </p>
              {data.instructions && (
                <details className="whitespace-pre-wrap rounded-xl border border-line bg-surface p-4 leading-7">
                  <summary className="cursor-pointer font-semibold">
                    {studentText("instructions")}
                  </summary>
                  {data.instructions}
                </details>
              )}
              {/* Answer progress only matters while answering; the score card covers results. */}
              {!reviewing && (
                <>
                  <div className="flex items-center justify-between text-sm">
                    <span>
                      {studentText("answered2")} {answered}/
                      {data.questions.length} {studentText("questions")}
                    </span>
                    {starredCount > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                        <Star
                          size={12}
                          className="fill-amber-400 text-amber-500"
                        />{" "}
                        {starredCount} {studentText("review2")}
                      </span>
                    )}
                  </div>
                  <progress
                    aria-label={studentText("answerProgress")}
                    max={data.questions.length}
                    value={answered}
                    className="h-2 w-full accent-brand-700"
                  />
                </>
              )}
              <nav
                aria-label={studentText("questionNavigation")}
                className="grid max-h-60 grid-cols-5 gap-1.5 overflow-y-auto p-1 sm:grid-cols-6 lg:max-h-[380px] lg:grid-cols-5"
              >
                {data.questions.map((q, index) => {
                  const isAnswered = Boolean(values[q.id]?.trim());
                  const isCurrent = selected === index;
                  const isStarred = Boolean(starred[q.id]);
                  const qReview = reviewMap.get(q.id);

                  let buttonClass = "border-line bg-surface hover:bg-brand-50";
                  let statusBadge = null;

                  if (submissionId && qReview && scoreVisible) {
                    if (qReview.isCorrect === true) {
                      buttonClass = isCurrent
                        ? "border-emerald-700 bg-emerald-700 text-white ring-2 ring-emerald-700 ring-offset-1 font-bold"
                        : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 font-semibold";
                      statusBadge = (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                            isCurrent
                              ? "bg-white text-emerald-800"
                              : "bg-emerald-600 text-white",
                          )}
                        >
                          ✓
                        </span>
                      );
                    } else if (qReview.isCorrect === false) {
                      buttonClass = isCurrent
                        ? "border-rose-700 bg-rose-700 text-white ring-2 ring-rose-700 ring-offset-1 font-bold"
                        : "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 font-semibold";
                      statusBadge = (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                            isCurrent
                              ? "bg-white text-rose-800"
                              : "bg-rose-600 text-white",
                          )}
                        >
                          ✕
                        </span>
                      );
                    } else {
                      buttonClass = isCurrent
                        ? "border-blue-700 bg-blue-700 text-white ring-2 ring-blue-700 ring-offset-1 font-bold"
                        : "border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100 font-semibold";
                      statusBadge = (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                            isCurrent
                              ? "bg-white text-blue-800"
                              : "bg-blue-500 text-white",
                          )}
                        >
                          ⏳
                        </span>
                      );
                    }
                  } else {
                    if (isCurrent) {
                      buttonClass =
                        "border-brand-700 bg-brand-700 text-white ring-2 ring-brand-700 ring-offset-1";
                    } else if (isStarred) {
                      buttonClass =
                        "border-amber-400 bg-amber-50/90 text-amber-950 font-bold";
                    } else if (isAnswered) {
                      buttonClass =
                        "border-green-400 bg-green-50 text-green-900";
                    }
                    if (isAnswered) {
                      statusBadge = (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                            isCurrent
                              ? "bg-white text-brand-700"
                              : "bg-green-600 text-white",
                          )}
                        >
                          ✓
                        </span>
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
                        "relative flex min-h-11 items-center justify-center gap-1.5 rounded-lg border px-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 cursor-pointer",
                        buttonClass,
                      )}
                    >
                      {isStarred && (
                        <Star
                          size={13}
                          className={cn(
                            "shrink-0",
                            isCurrent
                              ? "fill-amber-300 text-amber-300"
                              : "fill-amber-400 text-amber-500",
                          )}
                          aria-label={studentText("markedForReview2")}
                        />
                      )}
                      <span>{index + 1}</span>
                      {statusBadge}
                    </button>
                  );
                })}
              </nav>
              {submissionId ? (
                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                    <span
                      className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-emerald-600 text-[9px] font-bold text-white"
                      aria-hidden="true"
                    >
                      ✓
                    </span>{" "}
                    Correct
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-rose-800">
                    <span
                      className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-rose-600 text-[9px] font-bold text-white"
                      aria-hidden="true"
                    >
                      ✕
                    </span>{" "}
                    Incorrect
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-blue-800">
                    <span
                      className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-blue-500 text-[9px] font-bold text-white"
                      aria-hidden="true"
                    >
                      ⏳
                    </span>{" "}
                    Pending
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-3 w-3 rounded bg-brand-700"
                      aria-hidden="true"
                    />{" "}
                    Current
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-green-600 text-[9px] font-bold text-white"
                      aria-hidden="true"
                    >
                      ✓
                    </span>{" "}
                    Answered
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Star
                      size={13}
                      className="fill-amber-400 text-amber-500"
                      aria-hidden="true"
                    />{" "}
                    Review
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span
                      className="inline-block h-3 w-3 rounded border border-line bg-surface"
                      aria-hidden="true"
                    />{" "}
                    Unanswered
                  </span>
                </div>
              )}
              {!reviewing && (
                <p className="text-xs leading-5 text-ink-muted">
                  {studentText("submitBeforeTheDeadlineSavingIsNotSubmitting")}
                </p>
              )}
            </div>
          </aside>
          <section
            ref={questionPanel}
            aria-label={studentText("currentQuestion")}
            className="order-2 min-w-0 scroll-mt-24 space-y-4"
          >
            {submissionId &&
              feedbackVisible &&
              (aiFeedback?.generationStatus === "Pending" ||
                aiFeedback?.generationStatus === "Processing") && (
                <div
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-full border",
                    pollExhausted
                      ? "text-amber-800 bg-amber-50 border-amber-200"
                      : "text-blue-800 bg-blue-50 border-blue-200",
                  )}
                >
                  {pollExhausted ? (
                    <>
                      <AlertTriangle
                        size={13}
                        className="text-amber-600 shrink-0"
                      />
                      <span>
                        AI analysis is taking longer than expected. Refresh
                        later.
                      </span>
                    </>
                  ) : (
                    <>
                      <DolphinSpinner
                        size={13}
                        className="text-blue-600 shrink-0"
                      />
                      <span>AI analyzing Essay questions...</span>
                    </>
                  )}
                </div>
              )}

            {/* Listening audio (from develop) stays; the duplicate question bar is removed. */}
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
                  // Name the questions that share this passage so students know when it changes.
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
                // The result card below already says Correct/Incorrect for this question.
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
    </div>
  );
}
