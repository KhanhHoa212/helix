import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Save, Send } from "lucide-react";
import { Button, PageHeader } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { submissionsApi } from "@/features/submissions/api/submissionsApi";
import {
  answerPayload,
  pendingQuestionImages,
} from "@/features/exercises/model";
import type { StudentExercise } from "@/features/exercises/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDateTime } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";

export default function ExercisePage() {
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const query = useQuery({
    queryKey: ["student-exercise", id],
    queryFn: ({ signal }) => exercisesApi.student(id, signal),
  });
  if (query.isPending) return <LoadingState label="Loading exercise…" />;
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
}: {
  data: StudentExercise;
  onSubmitted: () => Promise<StudentExercise>;
}) {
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
  const [busy, setBusy] = useState(false);
  const [submissionConfirmed, setSubmissionConfirmed] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Draft loaded");
  const [error, setError] = useState("");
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
  const navigation = useUnsavedChanges(dirty || busy);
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
    setSaveStatus("Saving…");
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
        setSaveStatus("Draft saved");
      } else setSaveStatus("New unsaved changes");
      setError("");
    } catch (failure) {
      autoSavePaused.current = true;
      setSaveStatus("Not saved");
      setError(
        `${normalizeApiError(failure).message} Your answers are still on screen; try saving again.`,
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
    setSaveStatus("Unsaved changes");
  }
  async function submit() {
    if (submitting.current || closed) return;
    if (pendingImages.length) {
      setError(
        "Some question images have not loaded. Reload images before submitting.",
      );
      setConfirm(false);
      return;
    }
    if (saving.current) {
      setError("Your draft is being saved. Please wait before submitting.");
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
          ? "Your submission was received, but its status could not be refreshed. Reload status; do not submit again."
          : `${normalizeApiError(failure).message} Submission has not been confirmed; your answers are preserved.`,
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
        `${normalizeApiError(failure).message} Reload status before trying again.`,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  async function reloadState() {
    if (saving.current || submitting.current) {
      setError("Saving or submitting. Please wait before reloading.");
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
      setSaveStatus("Saved draft loaded");
      setConfirmReload(false);
      setSubmissionConfirmed(Boolean(fresh.submissionId));
      setError("");
    } catch (failure) {
      setError(normalizeApiError(failure).message);
      setConfirmReload(false);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={confirmReload}
        title="Reload saved answers?"
        description="Unsaved answers in this window will be replaced by the saved version."
        confirmLabel="Discard answers and reload"
        cancelLabel="Keep working"
        helpText=""
        busy={busy}
        onCancel={() => setConfirmReload(false)}
        onConfirm={() => void reloadState()}
      />
      <ConfirmDialog
        open={navigation.state === "blocked"}
        title="Leave the exercise?"
        description="Unsaved answers will be lost. If submitting, wait for confirmation."
        confirmLabel="Leave page"
        cancelLabel="Stay"
        helpText=""
        busy={busy}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />
      <Link
        to="/student/assignments"
        className="inline-flex items-center gap-2 text-sm text-brand-700"
      >
        <ArrowLeft size={16} /> My assignments
      </Link>
      <PageHeader
        title={data.title}
        description={`Deadline: ${formatDateTime(data.deadline)}. Submissions close at this exact time.`}
      />
      {data.submissionId && (
        <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-5">
          <CheckCircle2 className="text-green-700" />
          <div>
            <strong>Submission received</strong>
            <p className="text-sm">
              Status:{" "}
              {data.submissionStatus === "Returned"
                ? "Grade returned"
                : data.submissionStatus === "Graded"
                  ? "Graded, awaiting release"
                  : "Submitted"}
              . Your official grade appears after the teacher returns it.
            </p>
            {data.canWithdraw &&
              now + serverOffset < Date.parse(data.deadline) && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setConfirmWithdraw(true)}
                >
                  Withdraw to edit
                </Button>
              )}
          </div>
        </div>
      )}
      {closed && !data.submissionId && !submissionConfirmed && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          This assignment is closed. Only the teacher can reopen the deadline.
        </p>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
          <button
            type="button"
            className="ml-2 underline"
            disabled={busy}
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadState()
            }
          >
            Reload status
          </button>
        </p>
      )}
      <a
        href="#exercise-controls"
        className="sticky top-[70px] z-30 block rounded-xl border border-brand-600 bg-white px-4 py-3 text-center text-sm font-semibold text-brand-800 shadow-sm lg:hidden"
      >
        Questions / Save / Submit
      </a>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <main className="min-w-0 space-y-5 lg:order-1 order-2">
          {data.instructions && (
            <section className="whitespace-pre-wrap rounded-2xl border border-line bg-surface p-5 leading-7">
              <h2 className="mb-2 font-bold">Instructions</h2>
              {data.instructions}
            </section>
          )}
          {data.questions.map((q, index) => (
            <AnswerQuestion
              key={q.id}
              {...q}
              number={index + 1}
              multiline={q.kind === "Essay"}
              imageUrl={data.imageUrls[q.id]}
              onImageLoad={() =>
                setLoadedImages((images) => ({
                  ...images,
                  [q.id]: data.imageUrls[q.id],
                }))
              }
              onImageError={() =>
                setLoadedImages((images) => ({ ...images, [q.id]: "" }))
              }
              value={values[q.id] ?? ""}
              onChange={(value) => change(q.id, value)}
              disabled={closed || busy}
            />
          ))}
        </main>
        <aside
          id="exercise-controls"
          className="order-1 scroll-mt-32 space-y-4 rounded-2xl border border-line bg-surface p-5 lg:order-2 lg:sticky lg:top-24"
        >
          {pendingImages.length > 0 && (
            <div
              role="alert"
              className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm"
            >
              <p>
                {pendingImages.length} image(s) have not loaded. You can save a
                draft, but must view all images before submitting.
              </p>
              <Button
                variant="secondary"
                disabled={refreshingImages}
                onClick={async () => {
                  setRefreshingImages(true);
                  try {
                    await onSubmitted();
                  } catch (failure) {
                    setError(normalizeApiError(failure).message);
                  } finally {
                    setRefreshingImages(false);
                  }
                }}
              >
                Reload images
              </Button>
            </div>
          )}
          <h2 className="font-bold">Your progress</h2>
          <p className="text-sm">
            Answered {answered}/{data.questions.length} questions
          </p>
          <progress
            aria-label="Answer progress"
            max={data.questions.length}
            value={answered}
            className="h-2 w-full accent-brand-700"
          />
          <div className="grid max-h-52 grid-cols-5 gap-2 overflow-auto">
            {data.questions.map((q, index) => (
              <a
                key={q.id}
                aria-label={`Go to question ${index + 1}${values[q.id]?.trim() ? ", answered" : ", unanswered"}`}
                href={`#question-${q.id}`}
                className={cn(
                  "grid h-9 place-items-center rounded-lg border text-sm",
                  values[q.id]?.trim()
                    ? "border-brand-600 bg-brand-50 text-brand-800"
                    : "border-line",
                )}
              >
                {index + 1}
              </a>
            ))}
          </div>
          {!data.submissionId && (
            <>
              <p className="text-xs leading-5 text-ink-muted" role="status">
                {saveStatus}. Saving a draft does not submit it.
              </p>
              <Button
                variant="secondary"
                icon={Save}
                disabled={closed || busy}
                onClick={() => void save()}
              >
                Save draft
              </Button>
              <Button
                icon={Send}
                disabled={closed || busy || pendingImages.length > 0}
                onClick={() => setConfirm(true)}
              >
                {busy ? "Submitting…" : "Submit exercise"}
              </Button>
            </>
          )}
          <p className="text-xs leading-5 text-ink-muted">
            Check unanswered questions before submitting. Your work is not
            submitted automatically at the deadline.
          </p>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmWithdraw}
        cancelLabel="Cancel"
        helpText=""
        title="Withdraw to edit and resubmit?"
        description="Your answers will be restored to a draft. This attempt will no longer count as submitted and its suggested score will be cleared. Submit again before the deadline; the new submission counts toward your allowed attempts."
        confirmLabel="Withdraw to edit"
        onConfirm={() => void withdraw()}
        onCancel={() => setConfirmWithdraw(false)}
      />
      <ConfirmDialog
        open={confirm}
        cancelLabel="Continue working"
        helpText=""
        tone="primary"
        title="Confirm submission?"
        description={`You have answered ${answered}/${data.questions.length} questions. ${data.questions.length - answered} remain unanswered. You cannot edit this attempt directly after submitting.`}
        confirmLabel="Confirm submission"
        onConfirm={() => void submit()}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
