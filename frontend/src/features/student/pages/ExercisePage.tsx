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
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Lock,
  Save,
  Send,
  Star,
  XCircle,
} from "lucide-react";
import { Badge, Button, PageHeader } from "@/components/ui";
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

export default function ExercisePage() {
  useTranslation("studentAssignments");
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const context = useQuery({
    queryKey: ["student-assignment-context", id],
    queryFn: ({ signal }) =>
      assignmentsApi.list({ assignmentId: id, pageSize: 1 }, { signal }),
  });
  const assignment = context.data?.items.find((item) => item.id === id);
  const slotPath = assignment?.sessionId
    ? studentSlotPath(assignment.classId, assignment.sessionId)
    : undefined;
  const query = useQuery({
    queryKey: ["student-exercise", id],
    queryFn: ({ signal }) => exercisesApi.student(id, signal),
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
  return (
    <ExerciseForm
      key={`${id}-${query.data.submissionId ?? "draft"}`}
      data={query.data}
      slotPath={slotPath}
      onSubmitted={async () => {
        const result = await query.refetch({ throwOnError: true });
        return result.data!;
      }}
    />
  );
}

function ExerciseForm({
  data,
  onSubmitted,
  slotPath,
}: {
  data: StudentExercise;
  onSubmitted: () => Promise<StudentExercise>;
  slotPath?: string;
}) {
  const navigate = useNavigate();
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(data.answers.map((a) => [a.questionId, a.value])),
  );
  const currentValues = useRef(values);
  const draftVersion = useRef(data.draftUpdatedAt);
  const saving = useRef(false);
  const submitting = useRef(false);
  const autoSavePaused = useRef(false);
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

  const { data: review } = useQuery<SubmissionExerciseReview>({
    queryKey: ["submission-exercise-review", submissionId],
    queryFn: ({ signal }) =>
      submissionAiFeedbackApi.getExerciseReview(submissionId!, signal),
    enabled: Boolean(submissionId),
  });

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

  const incorrectCount = useMemo(() => {
    if (!review?.questions) return 0;
    return review.questions.filter((q) => q.isCorrect === false).length;
  }, [review]);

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
  const save = useCallback(async () => {
    if (
      saving.current ||
      submitting.current ||
      submissionConfirmed ||
      !data.acceptingAnswers ||
      Date.now() + serverOffset >= Date.parse(data.deadline)
    )
      return;
    saving.current = true;
    setSaveStatus(studentMessage("saving"));
    const snapshot = currentValues.current;
    try {
      const result = await exercisesApi.saveResponse(
        data.assignmentId,
        answerPayload(snapshot),
        draftVersion.current,
      );
      draftVersion.current = result.updatedAt;
      if (currentValues.current === snapshot) {
        setDirty(false);
        setSaveStatus(studentMessage("draftSaved"));
      } else setSaveStatus(studentMessage("newUnsavedChanges"));
      setError("");
    } catch (failure) {
      autoSavePaused.current = true;
      setSaveStatus(studentMessage("notSaved"));
      setError(
        studentMessage("yourAnswersAreStillOnScreenTrySaving", {
          error: getErrorMessage(normalizeApiError(failure)),
        }),
      );
    } finally {
      saving.current = false;
    }
  }, [
    data.assignmentId,
    data.acceptingAnswers,
    data.deadline,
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
    if (saving.current) {
      setError(studentMessage("yourDraftIsBeingSavedPleaseWaitBefore"));
      return;
    }
    submitting.current = true;
    setBusy(true);
    setConfirm(false);
    setError("");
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
        to={slotPath || "/student/assignments"}
        className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-brand-700 hover:bg-surface-muted hover:text-brand-900 -ml-2 self-start transition-colors"
      >
        <ArrowLeft size={16} />{" "}
        {slotPath ? studentText("backToSlot") : studentText("myAssignments")}
      </Link>
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="min-w-0 [&_h1]:break-words [&_h1]:[overflow-wrap:anywhere]">
          <PageHeader
            title={data.title}
            description={studentText("due2", {
              time: formatDateTime(data.deadline),
            })}
          />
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
      {data.submissionId && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/90 via-sky-50/60 to-white p-5 shadow-xs">
          <div className="flex items-start gap-3.5">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <CheckCircle2 size={22} />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-extrabold text-slate-900">
                  {!scoreVisible
                    ? "Submission Received · Awaiting Mentor Grading"
                    : !feedbackVisible
                      ? "Submission Received · Score Available"
                      : studentText(
                          "submissionReceivedReviewExplanationsActive",
                        )}
                </strong>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200">
                  {data.submissionStatus === "Returned"
                    ? studentText("gradeReturned2")
                    : data.submissionStatus === "Graded"
                      ? studentText("gradedAwaitingRelease")
                      : studentText("submittedStatus")}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                {!scoreVisible
                  ? "Your answers have been recorded. Your mentor has chosen to hold scores, answer keys, and explanations until the graded assignment is returned."
                  : !feedbackVisible
                    ? "You are viewing your submitted attempt and score breakdown. Detailed explanations will appear after your mentor returns the assignment."
                    : studentText("youAreViewingYourSubmittedQuizAttemptBelow")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {data.submissionStatus === "Returned" && (
              <Button
                variant="secondary"
                size="sm"
                icon={Award}
                onClick={() => navigate(`/student/grades/${data.assignmentId}`)}
                className="font-bold text-emerald-800 border-emerald-300 bg-emerald-50 hover:bg-emerald-100"
              >
                {studentText("viewMentorFeedback")}
              </Button>
            )}
            {data.canWithdraw &&
              now + serverOffset < Date.parse(data.deadline) && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => setConfirmWithdraw(true)}
                  className="text-amber-800 border-amber-300 hover:bg-amber-100 font-bold"
                >
                  {studentText("withdrawToEdit")}
                </Button>
              )}
          </div>
        </div>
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
                    data.questions.findIndex((q) => q.id === pendingImages[0]),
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
              <p className="text-sm text-ink-muted">
                {question?.options.length
                  ? question.kind === "MultipleChoice"
                    ? studentText("chooseAllAnswersThatApply")
                    : studentText("chooseOneAnswer")
                  : studentText("writeYourAnswer")}
              </p>
            </div>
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
            <div className="flex items-center justify-between text-sm">
              <span>
                {studentText("answered2")} {answered}/{data.questions.length}{" "}
                {studentText("questions")}
              </span>
              {starredCount > 0 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                  <Star size={12} className="fill-amber-400 text-amber-500" />{" "}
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
            {Boolean(submissionId && scoreVisible && incorrectCount > 0) && (
              <button
                type="button"
                onClick={() => {
                  const firstWrongIdx = data.questions.findIndex(
                    (q) => reviewMap.get(q.id)?.isCorrect === false,
                  );
                  if (firstWrongIdx !== -1) selectQuestion(firstWrongIdx);
                }}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3 py-2 text-xs font-bold text-rose-800 hover:bg-rose-100 transition-colors cursor-pointer shadow-xs"
              >
                <XCircle size={14} className="text-rose-600 shrink-0" />
                <span>Jump to mistakes ({incorrectCount} incorrect)</span>
              </button>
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
                    buttonClass = "border-green-400 bg-green-50 text-green-900";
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
            <p className="text-xs leading-5 text-ink-muted">
              {studentText("submitBeforeTheDeadlineSavingIsNotSubmitting")}
            </p>
          </div>
        </aside>
        <section
          ref={questionPanel}
          aria-label={studentText("currentQuestion")}
          className="order-2 min-w-0 scroll-mt-24 space-y-4"
        >
          {/* Post-Submission Result Card */}
          {submissionId && review && (
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-xs space-y-3">
              {!scoreVisible ||
              review.earnedPoints == null ||
              (review.requiresManualGrading &&
                autoGradedPossiblePoints === 0) ? (
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                    <Lock size={16} />
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        Submission Status:
                      </span>
                      <Badge tone="warning" className="text-xs font-bold">
                        PENDING MENTOR REVIEW
                      </Badge>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {scoreVisible
                        ? "Your essay responses are awaiting mentor grading."
                        : "Your answers are saved. Scores, answer keys, and detailed feedback will be released once your mentor grades and returns this assignment."}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                        {review.requiresManualGrading
                          ? "Auto-graded Score:"
                          : "Submission Score:"}
                      </span>
                      <strong className="text-base font-extrabold text-brand-900">
                        {review.earnedPoints} / {autoGradedPossiblePoints} pts
                      </strong>
                      {autoGradedPossiblePoints > 0 && (
                        <span className="text-xs font-bold text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200">
                          {Math.round(
                            (review.earnedPoints / autoGradedPossiblePoints) *
                              100,
                          )}
                          %
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted mt-1 flex items-center gap-2">
                      <span className="text-emerald-700 font-semibold">
                        ✓{" "}
                        {
                          review.questions.filter((q) => q.isCorrect === true)
                            .length
                        }{" "}
                        Correct
                      </span>
                      <span>·</span>
                      <span className="text-rose-700 font-semibold">
                        ✕{" "}
                        {
                          review.questions.filter((q) => q.isCorrect === false)
                            .length
                        }{" "}
                        Incorrect
                      </span>
                      {review.requiresManualGrading && (
                        <>
                          <span>·</span>
                          <span className="text-blue-700 font-semibold">
                            ⏳{" "}
                            {
                              review.questions.filter(
                                (q) =>
                                  q.kind === "Essay" || q.isCorrect === null,
                              ).length
                            }{" "}
                            Essay(s) pending review
                          </span>
                        </>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {review.requiresManualGrading && (
                      <Badge tone="warning" className="text-xs font-bold">
                        MANUAL GRADING REQUIRED
                      </Badge>
                    )}
                    {feedbackVisible &&
                      (aiFeedback?.generationStatus === "Pending" ||
                        aiFeedback?.generationStatus === "Processing") && (
                        <div
                          className={cn(
                            "flex items-center gap-1.5 text-xs px-3 py-1 rounded-full border",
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
                                AI analysis is taking longer than expected.
                                Refresh later.
                              </span>
                            </>
                          ) : (
                            <>
                              <Loader2
                                size={13}
                                className="animate-spin text-blue-600 shrink-0"
                              />
                              <span>AI analyzing Essay questions...</span>
                            </>
                          )}
                        </div>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}

          {question && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-5 py-3.5 shadow-xs">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex items-center justify-center rounded-lg bg-brand-50 px-3 py-1 text-xs font-extrabold text-brand-900 border border-brand-200/60">
                  {studentText("question")} {selected + 1} {studentText("of")}{" "}
                  {data.questions.length}
                </span>
                <span className="text-xs font-semibold text-ink-muted">
                  {question.points}{" "}
                  {studentText("pointUnit", { count: question.points })}
                </span>
              </div>
              <button
                type="button"
                onClick={() => toggleStar(question.id)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer",
                  starred[question.id]
                    ? "border-amber-300 bg-amber-50 text-amber-900 shadow-xs"
                    : "border-line bg-white text-ink-muted hover:border-amber-300 hover:bg-amber-50/40 hover:text-amber-800",
                )}
                aria-pressed={Boolean(starred[question.id])}
              >
                <Star
                  size={16}
                  className={cn(
                    "transition-transform",
                    starred[question.id]
                      ? "fill-amber-400 text-amber-500 scale-110"
                      : "text-slate-400 hover:text-amber-500",
                  )}
                />
                <span>
                  {starred[question.id]
                    ? studentText("markedForReview2")
                    : studentText("markForReview")}
                </span>
              </button>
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
                setLoadedImages((images) => ({ ...images, [question.id]: "" }))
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
            />
          )}
        </section>
      </div>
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
