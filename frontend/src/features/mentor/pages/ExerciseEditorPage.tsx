import type { UiError } from "@/shared/i18n/message";
import {
  formatMentorMessage,
  MentorNotice,
  mentorMessage,
  mentorStatus,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { exerciseReturnTo } from "@/features/exercises/navigation";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  Plus,
  Save,
  Upload,
  Trash2,
  Send,
  CheckCircle2,
  FileDown,
  Clock,
  Tv,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, Field, Modal, UploadZone } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import { matchesExerciseAnswer } from "@/components/common/exerciseAnswerFeedback";
import SourceCropPreview from "@/components/common/SourceCropPreview";
import ExerciseText from "@/components/common/ExerciseText";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import {
  EXERCISE_IMPORT_ACCEPT,
  MAX_EXERCISE_IMPORT_MB,
  isValidExerciseImportFile,
} from "@/features/exercises/importFile";
import {
  extractionPercent,
  runExerciseExtraction,
} from "@/features/exercises/extraction";
import { ExerciseAudioPlayer } from "@/features/exercises/components/ExerciseAudioPlayer";
import { ExerciseAudioControl } from "@/features/mentor/components/ExerciseAudioControl";
import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import {
  cropRegion,
  editQuestion,
  nextChoiceOptionId,
} from "@/features/exercises/model";
import type {
  ExerciseDraft,
  ExerciseExtractionProgress,
  ExerciseQuestion,
  ExerciseReview,
  QuestionKind,
} from "@/features/exercises/types";
import type { ApiError } from "@/shared/api/apiError";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import { ExerciseAiFeedbackListView } from "@/features/exercises/components/ExerciseAiFeedbackListView";
import { DolphinSpinner } from "@/components/common/DolphinMascot";

function questionKinds(): { value: QuestionKind; label: string }[] {
  return [
    { value: "SingleChoice", label: mentorText("singleChoice1CorrectAnswer") },
    {
      value: "MultipleChoice",
      label: mentorText("multipleChoiceMultipleAnswers"),
    },
    { value: "TrueFalse", label: mentorText("trueFalse") },
    { value: "ShortAnswer", label: mentorText("shortAnswer") },
    { value: "Essay", label: mentorText("essay") },
    { value: "FillBlank", label: mentorText("fillInTheBlanks") },
  ];
}

const control =
  "min-w-0 w-full max-w-full rounded-lg border border-line bg-surface p-2.5 text-sm";

type AnswerStatus = "checked" | "source" | "ai" | "missing" | "manual";

/** Where a question's answer key came from, so the mentor knows what still needs checking. */
export function answerStatus(question: ExerciseQuestion): AnswerStatus {
  if (question.kind === "Essay" || question.kind === "FillBlank")
    return question.answerOrigin === "ai" && !question.reviewed
      ? "ai"
      : "manual";
  if (question.acceptedAnswers.filter((a) => a.trim()).length === 0)
    return "missing";
  if (question.reviewed) return "checked";
  if (question.answerOrigin === "source") return "source";
  if (question.answerOrigin === "ai") return "ai";
  return "checked";
}

const answerStatusStyle: Record<AnswerStatus, string> = {
  checked: "border-emerald-200 bg-emerald-50 text-emerald-800",
  source: "border-emerald-200 bg-emerald-50 text-emerald-800",
  ai: "border-amber-300 bg-amber-50 text-amber-900",
  missing: "border-red-200 bg-red-50 text-red-800",
  manual: "border-line bg-surface-muted text-ink-muted",
};

function answerStatusLabel(status: AnswerStatus): string {
  return {
    checked: mentorText("answerStatusChecked"),
    source: mentorText("answerStatusSource"),
    ai: mentorText("answerStatusAi"),
    missing: mentorText("answerStatusMissing"),
    manual: mentorText("answerStatusManual"),
  }[status];
}

const needsCheck = (q: ExerciseQuestion) => {
  const status = answerStatus(q);
  return status === "ai" || status === "missing";
};

/** First place the question's wording appears in a source section, for highlighting. */
function findInSource(text: string, prompt: string): [number, number] | null {
  const plain = prompt
    .replace(/<\/?u>/g, "")
    .replace(/_{3,}/g, " ")
    .trim();
  const words = plain
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .slice(0, 6);
  if (words.length < 2) return null;
  const escaped = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const match = new RegExp(escaped.join("[\\s\\S]{0,12}?"), "i").exec(text);
  return match ? [match.index, match.index + match[0].length] : null;
}
export default function ExerciseEditorPage() {
  useTranslation("mentor");
  const { assignmentId } = useParams();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const returnTo = exerciseReturnTo(
    location.state?.returnTo ?? searchParams.get("returnTo"),
  );
  const id = Number(assignmentId);
  const initialPractice =
    searchParams.get("mode") === "practice" ||
    searchParams.get("practice") === "true";
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["exercise-review", id],
    queryFn: ({ signal }) => exercisesApi.review(id, signal),
    refetchOnMount: "always",
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replacement, setReplacement] = useState<File | null>(null);
  const [reading, setReading] = useState<ExerciseExtractionProgress | null>(
    null,
  );
  const [readingError, setReadingError] = useState<ApiError | null>(null);
  const readingAbort = useRef<AbortController | null>(null);

  function readQuestions(start: ExerciseExtractionProgress) {
    if (readingAbort.current) return;
    const controller = new AbortController();
    readingAbort.current = controller;
    setReadingError(null);
    void runExerciseExtraction(id, start, setReading, controller.signal)
      .then(async () => {
        await query.refetch();
      })
      .catch((error: unknown) => {
        const apiError = normalizeApiError(error);
        if (apiError.code !== "CANCELLED") setReadingError(apiError);
      })
      .finally(() => {
        if (readingAbort.current === controller) readingAbort.current = null;
      });
  }

  // A file left mid-reading (dialog closed, page reloaded) continues from the saved position.
  const status = query.data?.status;
  const savedBatches = query.data?.draft?.extractedBatches ?? 0;
  const savedCount = query.data?.draft?.questions?.length ?? 0;
  useEffect(() => {
    if (status !== "processing" || readingAbort.current) return;
    const start = {
      status: "processing",
      completedBatches: savedBatches,
      // The server answers with the real total on the first batch; 1 keeps the bar honest until then.
      totalBatches: Math.max(savedBatches + 1, 1),
      questionCount: savedCount,
      needsReviewCount: 0,
      updatedAt: "",
    };
    setReading(start);
    readQuestions(start);
    // readQuestions is stable for this page; the effect keys on the saved reading position only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, savedBatches]);
  useEffect(() => () => readingAbort.current?.abort(), []);

  async function finishReading() {
    readingAbort.current?.abort();
    readingAbort.current = null;
    setBusy(true);
    try {
      await exercisesApi.finishExtraction(id);
      await query.refetch();
      setReadingError(null);
    } catch (error) {
      toast.error(<MentorNotice message={normalizeApiError(error)} />);
    } finally {
      setBusy(false);
    }
  }
  async function upload(file?: File, expectedUpdatedAt?: string) {
    if (!file || busy) return;
    if (!isValidExerciseImportFile(file)) {
      toast.error(
        <MentorNotice
          message={mentorMessage("exerciseImportFileRule", {
            size: MAX_EXERCISE_IMPORT_MB,
          })}
        />,
      );
      return;
    }
    setBusy(true);
    try {
      const result = await exercisesApi.import(
        id,
        file,
        setProgress,
        expectedUpdatedAt,
      );
      setReplacement(null);
      const start = {
        status: "processing",
        completedBatches: 0,
        totalBatches: result.totalBatches,
        questionCount: 0,
        needsReviewCount: 0,
        updatedAt: result.updatedAt,
      };
      setReading(start);
      readQuestions(start);
      await query.refetch();
    } catch (error) {
      toast.error(<MentorNotice message={normalizeApiError(error)} />);
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending || (query.isFetching && !query.isFetchedAfterMount))
    return <LoadingState label={mentorText("loadingExerciseEditor")} />;
  if (!query.data)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  const data = query.data;
  const manualAuthoring =
    data.status === "none" &&
    data.assignmentStatus === "Draft" &&
    !data.hasSubmissions;
  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={replacement !== null}
        title={mentorText("replaceExerciseFile")}
        description={mentorText(
          "theCurrentQuestionsAndAnswerKeyWillBeReplacedAfterTheNew",
        )}
        confirmLabel={mentorText("replaceFile")}
        cancelLabel={mentorText("keepCurrentFile")}
        helpText=""
        busy={busy}
        onCancel={() => setReplacement(null)}
        onConfirm={() =>
          void upload(replacement ?? undefined, data.updatedAt ?? undefined)
        }
      />
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-line">
        <div className="space-y-1">
          <Link
            to={returnTo}
            className="inline-flex min-h-8 items-center gap-1.5 text-xs font-bold text-brand-700 hover:text-brand-800 transition-colors"
          >
            <ArrowLeft size={14} /> {mentorText("backToAssignments")}{" "}
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight break-words">
            {data.title}
          </h1>
        </div>
      </div>
      {query.error && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          {mentorText("unableToRefreshStatusYourEditsHaveBeenPreserved")}{" "}
        </p>
      )}
      {!data.configured &&
        data.assignmentStatus === "Draft" &&
        !data.hasSubmissions && (
          <p
            role="alert"
            className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm"
          >
            {mentorText("exerciseAiNotConfigured")}
          </p>
        )}
      {data.status === "none" && !manualAuthoring && (
        <div className="space-y-4 max-w-2xl mx-auto">
          <UploadZone
            title={mentorText("dropYourExerciseFileHere")}
            description={mentorText("exerciseImportDropHelp")}
            accept={EXERCISE_IMPORT_ACCEPT}
            maxSizeMb={MAX_EXERCISE_IMPORT_MB}
            disabled={
              busy || !data.configured || data.assignmentStatus !== "Draft"
            }
            onChange={(file) => {
              if (file) void upload(file);
            }}
          />

          {busy && (
            <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-brand-900">
                <span>{mentorText("uploadingAndExtractingQuestions")}</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-brand-100">
                <div
                  className="h-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          <p className="flex items-start gap-1.5 text-xs leading-5 text-ink-muted">
            <Sparkles
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-700"
              aria-hidden="true"
            />
            <span>{mentorText("exerciseImportHint")}</span>
          </p>
          <a
            href="/templates/helix-exercise-template.docx"
            download
            className="inline-flex min-h-8 items-center gap-1.5 text-xs font-bold text-brand-700 underline underline-offset-2 hover:text-brand-800"
          >
            <FileDown className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{mentorText("exerciseTemplateDownload")}</span>
            <span className="font-normal text-ink-muted no-underline">
              · {mentorText("exerciseTemplateHelp")}
            </span>
          </a>
        </div>
      )}
      {data.status === "processing" && (
        <div
          className="mx-auto my-6 max-w-xl space-y-4 rounded-2xl border border-brand-200 bg-surface p-6 text-center shadow-sm sm:p-10"
          role="status"
          aria-live="polite"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            {readingError ? (
              <AlertTriangle
                className="h-7 w-7 text-amber-600"
                aria-hidden="true"
              />
            ) : (
              <DolphinSpinner className="h-7 w-7" />
            )}
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink">
              {readingError
                ? mentorText("exerciseReadingPaused")
                : mentorText("exerciseReadingTitle")}
            </h2>
            <p className="text-sm text-ink-muted">
              {readingError
                ? formatMentorMessage(readingError)
                : reading && reading.totalBatches > 1
                  ? mentorText("exerciseImportReadingPart", {
                      part: Math.min(
                        reading.completedBatches + 1,
                        reading.totalBatches,
                      ),
                      total: reading.totalBatches,
                      count: reading.questionCount,
                    })
                  : mentorText("exerciseImportReading", {
                      count:
                        reading?.questionCount ?? data.draft.questions.length,
                    })}
            </p>
          </div>
          <div className="mx-auto h-2 max-w-sm overflow-hidden rounded-full bg-brand-100">
            <div
              className="h-full rounded-full bg-brand-700 transition-all duration-300"
              style={{ width: `${Math.max(6, extractionPercent(reading))}%` }}
            />
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {readingError && (
              <Button
                disabled={busy}
                onClick={() =>
                  readQuestions(
                    reading ?? {
                      status: "processing",
                      completedBatches: savedBatches,
                      totalBatches: savedBatches + 1,
                      questionCount: savedCount,
                      needsReviewCount: 0,
                      updatedAt: "",
                    },
                  )
                }
              >
                {mentorText("exerciseImportContinue")}
              </Button>
            )}
            {(readingError || (reading?.questionCount ?? 0) > 0) && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void finishReading()}
              >
                {mentorText("exerciseReadingStopAndReview")}
              </Button>
            )}
          </div>
        </div>
      )}
      {/* "queued" only remains on files uploaded before AI import; they need a fresh upload. */}
      {(data.status === "failed" || data.status === "queued") && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6">
          <p role="alert">
            {data.failure || mentorText("exerciseUploadAgain")}
          </p>
          {data.assignmentStatus === "Draft" && (
            <label className="ml-3 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-brand-700">
              <Upload size={16} /> {mentorText("chooseAnotherWordPdfFile")}{" "}
              <input
                type="file"
                className="sr-only"
                accept={EXERCISE_IMPORT_ACCEPT}
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) setReplacement(file);
                }}
              />
            </label>
          )}
        </div>
      )}
      {(["review", "approved"].includes(data.status) || manualAuthoring) && (
        <Editor
          key={id}
          data={
            manualAuthoring
              ? {
                  ...data,
                  pages: [
                    {
                      number: 1,
                      text: "",
                      method: "manual",
                      warnings: [],
                      imageUrl: "",
                    },
                  ],
                }
              : data
          }
          initialPractice={initialPractice}
          statusVerified={query.isFetchedAfterMount && !query.error}
          returnTo={returnTo}
          onReplace={setReplacement}
          onSaved={async () => {
            const result = await query.refetch({ throwOnError: true });
            await cache.invalidateQueries({ queryKey: ["assignments"] });
            return result.data!;
          }}
        />
      )}
    </div>
  );
}
function Editor({
  data,
  statusVerified,
  initialPractice = false,
  onReplace,
  onSaved,
  returnTo,
}: {
  data: ExerciseReview;
  statusVerified: boolean;
  initialPractice?: boolean;
  onReplace: (file: File) => void;
  onSaved: () => Promise<ExerciseReview>;
  returnTo: string;
}) {
  useTranslation("mentor");
  const { t } = useTranslation();
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [editorTab, setEditorTab] = useState<"questions" | "aiFeedback">("questions");
  const [draft, setDraft] = useState<ExerciseDraft>(data.draft);
  const [baseVersion, setBaseVersion] = useState(
    data.updatedAt ?? data.assignmentUpdatedAt,
  );
  const [assignmentVersion, setAssignmentVersion] = useState(
    data.assignmentUpdatedAt,
  );
  const [pageNumber, setPageNumber] = useState(1);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(initialPractice);
  const [practiceMode, setPracticeMode] = useState(initialPractice);
  const [showSource, setShowSource] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishComplete, setPublishComplete] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [message, setMessage] = useState<UiError | string>("");
  const [syncError, setSyncError] = useState(false);
  const [versionConflict, setVersionConflict] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, string>>(
    {},
  );
  const [revealedQuestions, setRevealedQuestions] = useState<
    Record<string, boolean>
  >({});
  const drag = useRef<[number, number] | null>(null);

  const hasSubmissions = Boolean(data.hasSubmissions);
  const isPublished = data.assignmentStatus === "Published";
  const readOnly = data.assignmentStatus !== "Draft" || hasSubmissions;
  const staleVersion =
    versionConflict ||
    (data.updatedAt ?? data.assignmentUpdatedAt) !== baseVersion;
  const writeBlocked = !statusVerified || syncError || staleVersion;
  const hasSource = Boolean(
    data.sourceUrl || data.pages.some((p) => p.method !== "manual"),
  );

  const manualWordLayout = false;
  const needsManualQuestions = hasSource && draft.questions.length === 0;
  const isWordSource = /\.docx$/i.test(data.sourceName ?? "");
  const [onlyNeedsCheck, setOnlyNeedsCheck] = useState(false);
  const checkCount = draft.questions.filter(needsCheck).length;
  const sourceMatch = useRef<HTMLElement | null>(null);
  const question = draft.questions[selected];
  const page = data.pages.find((p) => p.number === pageNumber);
  const feedbackStatusQuery = useQuery({
    queryKey: ["exercise-ai-feedback-status", data.assignmentId],
    queryFn: ({ signal }) => aiFeedbackApi.getStatus(data.assignmentId, signal),
    enabled:
      data.assignmentStatus === "Draft" &&
      ["review", "approved"].includes((data.status ?? "").toLowerCase()),
    staleTime: 1000 * 30,
  });
  const navigation = useUnsavedChanges(dirty || busy);
  // Let the blocker see the committed, idle state before leaving the editor.
  useEffect(() => {
    if (publishComplete && !busy && !dirty) {
      navigate(returnTo, { replace: true });
    }
  }, [publishComplete, busy, dirty, navigate, returnTo]);
  function change(next: ExerciseDraft) {
    setDraft(next);
    setDirty(true);
    if (!syncError) {
      setMessage("");
    }
  }
  function update(changes: Partial<ExerciseQuestion>) {
    // Choosing or typing a key yourself counts as checking it.
    const checked =
      "acceptedAnswers" in changes || "options" in changes
        ? { reviewed: true }
        : {};
    const current = draft.questions[selected];
    // A passage shared by several questions is edited once for all of them.
    const sharedContext =
      "context" in changes && current?.context.trim() ? current.context : null;
    change({
      ...draft,
      questions: draft.questions.map((q, i) =>
        i === selected
          ? editQuestion(q, { ...changes, ...checked })
          : sharedContext !== null && q.context === sharedContext
            ? editQuestion(q, { context: changes.context ?? "" })
            : q,
      ),
    });
  }
  function add() {
    const next: ExerciseQuestion = {
      id: crypto.randomUUID(),
      kind: manualWordLayout ? "Essay" : "SingleChoice",
      prompt: "",
      context: "",
      options: manualWordLayout
        ? []
        : [
            { id: "A", text: "" },
            { id: "B", text: "" },
            { id: "C", text: "" },
            { id: "D", text: "" },
          ],
      acceptedAnswers: [],
      points: 1,
      sourcePage: pageNumber,
      reviewed: false,
      image: null,
      explanation: null,
    };
    change({ ...draft, questions: [...draft.questions, next] });
    setSelected(draft.questions.length);
  }
  async function saveDraft(silent = false): Promise<boolean> {
    if (busy || readOnly || preview || writeBlocked) return false;
    setBusy(true);
    setMessage("");
    try {
      await exercisesApi.save(data.assignmentId, baseVersion!, draft, false);
      setDirty(false);
    } catch (error) {
      const normalized = normalizeApiError(error);
      if (normalized.status === 409) setVersionConflict(true);
      setMessage(normalized);
      setBusy(false);
      return false;
    }

    try {
      const refreshed = await onSaved();
      setBaseVersion(refreshed.updatedAt ?? refreshed.assignmentUpdatedAt);
      setAssignmentVersion(refreshed.assignmentUpdatedAt);
      setDraft(refreshed.draft);
      setSyncError(false);
      if (!silent) {
        toast.success(
          <MentorNotice message={mentorMessage("draftSavedSuccessfully")} />,
        );
      }
      return true;
    } catch {
      setSyncError(true);
      setMessage(
        mentorMessage(
          "questionsSavedToServerButRefreshingTheLatestStatusFailedYourCurrent",
        ),
      );
      toast.warning(
        <MentorNotice
          message={mentorMessage(
            "questionsSavedToServerButRefreshingStatusFailedPleaseReloadToSync",
          )}
        />,
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    await saveDraft(false);
  }

  async function ensureSavedForFeedback(): Promise<boolean> {
    if (busy) return false;
    if (!dirty && data.status !== "none") {
      return !syncError && !staleVersion;
    }
    if (draft.questions.length === 0) {
      toast.error(
        "Please add at least one question before managing AI feedback.",
      );
      return false;
    }
    return await saveDraft(true);
  }

  async function handlePublish() {
    if (busy || publishing || preview || writeBlocked || readOnly) return;
    if (draft.questions.length === 0) {
      toast.error(
        <MentorNotice
          message={mentorMessage("pleaseAddAtLeastOneQuestionBeforePublishing")}
        />,
      );
      return;
    }

    setPublishing(true);
    setBusy(true);
    setMessage("");

    try {
      let currentAssignmentVersion = assignmentVersion;
      if (dirty) {
        await exercisesApi.save(data.assignmentId, baseVersion!, draft, false);
        setDirty(false);
        let refreshed: ExerciseReview;
        try {
          refreshed = await onSaved();
        } catch (error) {
          setSyncError(true);
          throw error;
        }
        setBaseVersion(refreshed.updatedAt ?? refreshed.assignmentUpdatedAt);
        setAssignmentVersion(refreshed.assignmentUpdatedAt);
        setDraft(refreshed.draft);
        currentAssignmentVersion = refreshed.assignmentUpdatedAt;
      }

      if (!currentAssignmentVersion) {
        const refreshed = await onSaved();
        currentAssignmentVersion = refreshed.assignmentUpdatedAt;
      }
      if (!currentAssignmentVersion)
        throw new Error(
          mentorText(
            "theLatestAssignmentVersionIsUnavailableReloadBeforePublishing",
          ),
        );

      const published = await assignmentsApi.open(
        data.assignmentId,
        currentAssignmentVersion!,
      );
      cache.setQueryData<ExerciseReview>(
        ["exercise-review", data.assignmentId],
        (current) =>
          current
            ? {
                ...current,
                status: "approved",
                assignmentStatus: published.status,
                assignmentUpdatedAt: published.updatedAt,
              }
            : current,
      );
      void cache
        .invalidateQueries({ queryKey: ["exercise-review", data.assignmentId] })
        .catch(() => {});
      setDirty(false);
      setConfirmPublish(false);
      // Publishing is committed. A failed background refresh must not report it as failed.
      void cache
        .invalidateQueries({ queryKey: ["assignments"] })
        .catch(() => {});
      void cache
        .invalidateQueries({ queryKey: ["class-assignments"] })
        .catch(() => {});
      void cache
        .invalidateQueries({ queryKey: ["class-assignment-count"] })
        .catch(() => {});
      setPublishComplete(true);
      toast.success(
        <MentorNotice
          message={mentorMessage(
            "assignmentPublishedToClassStudentsCanNowAccessThisExercise",
          )}
        />,
      );
    } catch (error) {
      const normalized = normalizeApiError(error);
      if (normalized.status === 409) {
        setVersionConflict(true);
        setConfirmPublish(false);
      }
      setMessage(normalized);
      toast.error(<MentorNotice message={normalized} />);
    } finally {
      setPublishing(false);
      setBusy(false);
    }
  }

  async function handleUnpublish() {
    if (
      busy ||
      preview ||
      writeBlocked ||
      unpublishing ||
      !isPublished ||
      hasSubmissions
    )
      return;
    setUnpublishing(true);
    setBusy(true);
    try {
      let currentAssignmentVersion = assignmentVersion;
      if (!currentAssignmentVersion) {
        const refreshed = await onSaved();
        currentAssignmentVersion = refreshed.assignmentUpdatedAt;
      }
      await assignmentsApi.unpublish(
        data.assignmentId,
        currentAssignmentVersion!,
      );
      setConfirmUnpublish(false);
      toast.success(
        <MentorNotice
          message={mentorMessage(
            "assignmentRevertedToDraftYouCanNowReviseQuestionsFreely",
          )}
        />,
      );
      try {
        const refreshed = await onSaved();
        setBaseVersion(refreshed.updatedAt ?? refreshed.assignmentUpdatedAt);
        setAssignmentVersion(refreshed.assignmentUpdatedAt);
        setDraft(refreshed.draft);
      } catch {
        setSyncError(true);
        setMessage(
          mentorMessage(
            "theAssignmentWasRevertedToDraftButRefreshingItsStatusFailedReload",
          ),
        );
        toast.warning(
          <MentorNotice
            message={mentorMessage(
              "revertedToDraftReloadToSyncTheLatestStatus",
            )}
          />,
        );
      }
    } catch (error) {
      const normalized = normalizeApiError(error);
      if (normalized.status === 409) {
        setVersionConflict(true);
        setConfirmUnpublish(false);
      }
      toast.error(<MentorNotice message={normalized} />);
    } finally {
      setUnpublishing(false);
      setBusy(false);
    }
  }

  async function reloadDraft() {
    if (busy) return;
    setBusy(true);
    try {
      const refreshed = await onSaved();
      setDraft(refreshed.draft);
      setBaseVersion(refreshed.updatedAt ?? refreshed.assignmentUpdatedAt);
      setAssignmentVersion(refreshed.assignmentUpdatedAt);
      setSelected(0);
      setDirty(false);
      setSyncError(false);
      setVersionConflict(false);
      setMessage("");
      setConfirmReload(false);
      toast.success(
        <MentorNotice
          message={mentorMessage("editorSynchronizedWithLatestSavedVersion")}
        />,
      );
    } catch (error) {
      setMessage(normalizeApiError(error));
      setConfirmReload(false);
    } finally {
      setBusy(false);
    }
  }
  function point(event: PointerEvent<HTMLDivElement>): [number, number] {
    const r = event.currentTarget.getBoundingClientRect();
    return [
      (event.clientX - r.left) / r.width,
      (event.clientY - r.top) / r.height,
    ];
  }
  function endCrop(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !question || readOnly || busy) return;
    const region = cropRegion(pageNumber, drag.current, point(event));
    drag.current = null;
    if (region) update({ image: region });
  }
  const imageRegion =
    question?.image?.page === pageNumber ? question.image : null;

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={confirmReload}
        title={mentorText("reloadSavedVersion")}
        description={mentorText(
          "unsavedEditsWillBeReplacedByTheLatestSavedVersion",
        )}
        confirmLabel={mentorText("discardEditsAndReload")}
        cancelLabel={mentorText("keepEditing")}
        helpText=""
        busy={busy}
        onCancel={() => setConfirmReload(false)}
        onConfirm={() => void reloadDraft()}
      />
      <Modal
        open={confirmPublish}
        title={mentorText("publishAssignmentToClass")}
        description={mentorText(
          "studentsInTheAssignedClassWillBeAbleToViewAndComplete",
        )}
        onClose={
          publishing || busy ? undefined : () => setConfirmPublish(false)
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              disabled={publishing || busy}
              onClick={() => setConfirmPublish(false)}
            >
              {mentorText("keepReviewing")}{" "}
            </Button>
            <Button
              type="button"
              disabled={publishing || busy || writeBlocked || preview}
              onClick={() => void handlePublish()}
              isLoading={publishing}
              icon={Send}
              aria-disabled={writeBlocked || preview || undefined}
            >
              <span>
                {publishing
                  ? mentorText("publishing")
                  : mentorText("publishToClass2")}
              </span>
            </Button>
          </div>
        }
      >
        <p className="text-xs text-ink-muted">
          {mentorText(
            "oncePublishedTheExerciseQuestionsAndAnswerKeysWillBeLockedFor",
          )}{" "}
        </p>
        {(() => {
          const questionIds = new Set(draft.questions.map((q) => q.id));
          const feedbackItems = (feedbackStatusQuery.data?.items ?? []).filter(
            (item) => questionIds.has(item.questionId),
          );
          const approvedCount = feedbackItems.filter(
            (item) => item.status === "Approved",
          ).length;
          const pendingOrReviewCount = feedbackItems.filter(
            (item) =>
              item.status === "Pending" || item.status === "NeedsReview",
          ).length;

          if (pendingOrReviewCount > 0) {
            return (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Feedback reminder:</strong> {pendingOrReviewCount} AI
                feedback item(s) are still awaiting your approval and will not
                be shown to students yet. You can publish now anyway or click{" "}
                <strong>Keep reviewing</strong> to approve them first.
              </div>
            );
          }

          if (
            draft.questions.length > 0 &&
            feedbackItems.length > 0 &&
            approvedCount < draft.questions.length
          ) {
            return (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Feedback coverage:</strong> {approvedCount} of{" "}
                {draft.questions.length} question(s) have approved feedback.
                Questions without approved feedback will not show pre-generated
                explanations to students.
              </div>
            );
          }

          if (draft.questions.length > 0 && feedbackItems.length === 0) {
            return (
              <div className="mt-3 rounded-xl border border-line bg-surface-muted p-3 text-xs text-ink-muted">
                Tip: No approved AI feedback is attached yet. You can publish
                now or click <strong>Keep reviewing</strong> to generate and
                approve explanations first.
              </div>
            );
          }

          return null;
        })()}
      </Modal>
      <Modal
        open={confirmUnpublish}
        title={mentorText("revertAssignmentToDraft")}
        description={mentorText(
          "studentsWillNoLongerBeAbleToSeeOrTakeThisAssignment",
        )}
        onClose={
          unpublishing || busy ? undefined : () => setConfirmUnpublish(false)
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              disabled={unpublishing || busy}
              onClick={() => setConfirmUnpublish(false)}
            >
              {mentorText("cancel")}{" "}
            </Button>
            <Button
              type="button"
              disabled={unpublishing || busy || writeBlocked || preview}
              onClick={() => void handleUnpublish()}
              isLoading={unpublishing}
            >
              <span>
                {unpublishing
                  ? mentorText("reverting")
                  : mentorText("revertToDraft")}
              </span>
            </Button>
          </div>
        }
      >
        <p className="text-xs text-ink-muted">
          {mentorText(
            "sinceNoStudentsHaveSubmittedYetYouCanSafelyUnpublishAndEdit",
          )}{" "}
        </p>
      </Modal>
      <ConfirmDialog
        open={navigation.state === "blocked"}
        title={mentorText("leaveTheEditor")}
        description={mentorText("unsavedChangesWillBeLost")}
        confirmLabel={mentorText("leavePage")}
        cancelLabel={mentorText("stay")}
        helpText=""
        busy={busy}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />

      {/* Sticky Action Header Toolbar */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white/95 backdrop-blur-md p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <strong className="text-base text-ink">
                {draft.questions.length}{" "}
                {draft.questions.length === 1
                  ? mentorText("question")
                  : mentorText("questions")}
              </strong>
              <span className="text-xs text-ink-muted">
                {mentorText("maxScore3")} {data.maxScore}{" "}
                {mentorText("pts")}{" "}
              </span>
            </div>
            <p className="text-xs mt-0.5">
              {preview ? (
                <span className="font-medium text-ink-muted">
                  {practiceMode
                    ? mentorText("practiceMode")
                    : mentorText("preview")}{" "}
                  {mentorText("answersAreNotSaved")}{" "}
                </span>
              ) : isPublished ? (
                hasSubmissions ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{" "}
                    {mentorText("publishedToClassLocked")}{" "}
                    {data.hasSubmissions
                      ? mentorText("submissionsRecorded")
                      : ""}
                    )
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{" "}
                    {mentorText("publishedToClassRevertToDraftToEdit")}{" "}
                  </span>
                )
              ) : readOnly ? (
                <span className="font-medium text-ink-muted">
                  {data.assignmentStatus} {mentorText("readOnly2")}{" "}
                </span>
              ) : dirty ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                  <Clock className="h-3.5 w-3.5 text-amber-600" />{" "}
                  {mentorText("unsavedEdits")}{" "}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-medium text-ink-muted bg-surface-muted px-2 py-0.5 rounded-full border border-line">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />{" "}
                  {draft.questions.length
                    ? mentorText("savedDraftReviewBeforePublishing")
                    : mentorText("savedDraftAddQuestionsToContinue")}
                </span>
              )}
            </p>
          </div>
          {!preview && (
            <div className="flex gap-1 rounded-xl bg-surface-muted p-1 text-xs font-semibold border border-line">
              <button
                type="button"
                onClick={() => setEditorTab("questions")}
                className={cn(
                  "rounded-lg px-3 py-1.5 transition-colors cursor-pointer",
                  editorTab === "questions"
                    ? "bg-white text-ink shadow-2xs font-bold"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                {t("aiFeedback.tabQuestions")}
              </button>
              <button
                type="button"
                onClick={() => setEditorTab("aiFeedback")}
                className={cn(
                  "rounded-lg px-3 py-1.5 transition-colors flex items-center gap-1.5 cursor-pointer",
                  editorTab === "aiFeedback"
                    ? "bg-white text-ink shadow-2xs font-bold"
                    : "text-ink-muted hover:text-ink",
                )}
              >
                <Sparkles className="size-3 text-brand-600" />
                <span>{t("aiFeedback.tabAiFeedback")}</span>
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!preview && (
            <Button
              type="button"
              onClick={() => {
                setPreview(true);
                setPracticeMode(true);
              }}
              size="sm"
              variant="secondary"
              disabled={busy || draft.questions.length === 0}
              title={mentorText("practiceTogetherInClassWithInstantFeedback")}
            >
              <Tv className="h-3.5 w-3.5" />
              <span>{mentorText("practiceMode")}</span>
            </Button>
          )}

          {statusVerified && !readOnly && !preview && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors">
              <Upload size={14} /> {mentorText("replaceWordPdf")}{" "}
              <input
                type="file"
                className="sr-only"
                accept=".pdf,.docx,.doc"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) onReplace(file);
                }}
              />
            </label>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={preview ? ArrowLeft : Eye}
            onClick={() => {
              if (preview) {
                setPreview(false);
                setPracticeMode(false);
              } else {
                setPreview(true);
                setPracticeMode(false);
              }
            }}
            disabled={busy || (!preview && draft.questions.length === 0)}
          >
            {preview ? mentorText("backToEditor") : mentorText("preview")}
          </Button>
          {statusVerified && !readOnly && !preview && (
            <Button
              icon={Save}
              variant="secondary"
              size="sm"
              disabled={busy || writeBlocked}
              onClick={() => void save()}
            >
              {isPublished
                ? mentorText("saveChanges")
                : mentorText("saveDraft")}
            </Button>
          )}
          {statusVerified &&
            !preview &&
            (data.assignmentStatus === "Draft" && !hasSubmissions ? (
              <Button
                type="button"
                disabled={busy || writeBlocked || draft.questions.length === 0}
                onClick={() => setConfirmPublish(true)}
                size="sm"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{mentorText("publishToClass2")}</span>
              </Button>
            ) : (
              isPublished &&
              !hasSubmissions && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy || writeBlocked}
                  onClick={() => setConfirmUnpublish(true)}
                  className="text-xs text-amber-800 hover:bg-amber-50 hover:text-amber-900 font-bold"
                  title={mentorText(
                    "revertToDraftBeforeRevisingTheQuestionSet",
                  )}
                >
                  {mentorText("revertToDraft")}{" "}
                </Button>
              )
            ))}
        </div>
      </div>
      {(syncError || staleVersion) && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div>
            <strong>
              {staleVersion
                ? mentorText("theSavedVersionHasChanged")
                : mentorText("updateSavedButStatusRefreshFailed")}
            </strong>
            <p className="mt-0.5">
              {staleVersion
                ? mentorText(
                    "yourCurrentQuestionsArePreservedReloadAndReviewTheLatestVersionBefore",
                  )
                : mentorText(
                    "yourChangesWereSavedOnTheServerReloadBeforeMakingFurtherChanges",
                  )}
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadDraft()
            }
            disabled={busy}
          >
            {mentorText("reloadToSync")}{" "}
          </Button>
        </div>
      )}
      {needsManualQuestions && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>{mentorText("exerciseImportNoneFound")}</strong>{" "}
          {mentorText(
            "useTheOriginalToAddAndCheckEveryQuestionBeforePublishing",
          )}{" "}
          {data.sourceUrl && (
            <a
              href={data.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-2 font-semibold underline underline-offset-2"
            >
              {mentorText("downloadOriginal")}{" "}
            </a>
          )}
        </div>
      )}
      {message && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {formatMentorMessage(message)}
        </p>
      )}
      {!preview && checkCount > 0 && !readOnly && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <Sparkles
            className="h-4 w-4 shrink-0 text-amber-700"
            aria-hidden="true"
          />
          <span>
            {mentorText("exerciseReviewSummary", { count: checkCount })}
          </span>
          <button
            type="button"
            className="ml-auto min-h-8 font-semibold underline underline-offset-2"
            onClick={() => {
              const index = draft.questions.findIndex(needsCheck);
              if (index >= 0) {
                setSelected(index);
                setPageNumber(draft.questions[index].sourcePage);
              }
            }}
          >
            {mentorText("exerciseReviewNext")}
          </button>
        </div>
      )}
      {!preview && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {!preview && hasSource && (
            <Button
              variant="ghost"
              aria-expanded={showSource}
              aria-controls="exercise-source"
              onClick={() => setShowSource(!showSource)}
            >
              {showSource
                ? mentorText("hideSource")
                : mentorText("compareWithSource")}
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadDraft()
            }
          >
            {mentorText("reloadSavedVersion2")}{" "}
          </Button>
        </div>
      )}
      {readOnly && (
        <p className="rounded-xl bg-brand-50 p-4">
          {isPublished
            ? mentorText("thisExerciseIsPublished")
            : mentorText("assignmentStatusDescription", {
                status: mentorStatus(data.assignmentStatus),
              })}{" "}
          {mentorText("questionsAndAnswerKeysAreReadOnly")}{" "}
        </p>
      )}
      {preview ? (
        <div className="grid items-start gap-5 lg:grid-cols-[300px_1fr] xl:grid-cols-[320px_1fr]">
          <aside
            aria-label={mentorText("previewQuestionControls")}
            className="min-w-0 space-y-3.5 rounded-xl border border-line bg-surface p-4 shadow-2xs lg:sticky lg:top-20"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border",
                    practiceMode
                      ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                      : "bg-brand-50 text-brand-700 border-brand-200",
                  )}
                >
                  {practiceMode ? (
                    <>
                      <Tv size={12} className="text-emerald-700" />{" "}
                      {mentorText("practice")}{" "}
                    </>
                  ) : (
                    <>
                      <Eye size={12} className="text-brand-700" />{" "}
                      {mentorText("preview")}{" "}
                    </>
                  )}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setPracticeMode(!practiceMode)}
                >
                  {practiceMode
                    ? mentorText("normalPreview")
                    : mentorText("practiceMode")}
                </Button>
              </div>
              <h2 className="text-base font-bold pt-1 text-ink">
                {question
                  ? mentorText("questionPosition", {
                      number: selected + 1,
                      total: draft.questions.length,
                    })
                  : mentorText("noQuestionsYet")}
              </h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                {practiceMode
                  ? mentorText(
                      "selectingAnAnswerShowsInstantFeedbackForAutomaticallyGradedQuestions",
                    )
                  : question?.options.length
                    ? question.kind === "MultipleChoice"
                      ? mentorText("chooseAllAnswersThatApply")
                      : mentorText("chooseOneAnswer")
                    : mentorText("writeYourAnswer")}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowLeft}
                disabled={busy || selected === 0}
                onClick={() => {
                  setSelected(selected - 1);
                  setPageNumber(draft.questions[selected - 1].sourcePage);
                }}
                className="h-8.5 text-xs font-semibold"
              >
                {mentorText("previous")}{" "}
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowRight}
                disabled={busy || selected >= draft.questions.length - 1}
                onClick={() => {
                  setSelected(selected + 1);
                  setPageNumber(draft.questions[selected + 1].sourcePage);
                }}
                className="h-8.5 text-xs font-semibold"
              >
                {mentorText("next")}{" "}
              </Button>
            </div>

            {/* Quick action buttons for practice mode */}
            {practiceMode && question && (
              <div className="flex flex-col gap-1.5 pt-1 border-t border-line/60">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    setPreviewValues((prev) => {
                      const next = { ...prev };
                      delete next[question.id];
                      return next;
                    });
                    setRevealedQuestions((prev) => {
                      const next = { ...prev };
                      delete next[question.id];
                      return next;
                    });
                  }}
                  className="w-full"
                  title={mentorText("clearThisAnswerToTryAgain")}
                >
                  <RotateCcw size={13} /> {mentorText("resetQuestion")}{" "}
                  {selected + 1}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setRevealedQuestions((prev) => ({
                      ...prev,
                      [question.id]: !prev[question.id],
                    }))
                  }
                  className={cn(
                    "w-full",
                    revealedQuestions[question.id]
                      ? "text-emerald-800 bg-emerald-50 border-emerald-300"
                      : "text-brand-700 bg-brand-50 hover:bg-brand-100 border-brand-200",
                  )}
                >
                  <CheckCircle2 size={13} />
                  <span>
                    {revealedQuestions[question.id]
                      ? mentorText("answerRevealed")
                      : mentorText("revealThisAnswer")}
                  </span>
                </Button>
              </div>
            )}

            <p className="border-t border-line/60 pt-2.5 text-xs font-bold uppercase tracking-wider text-ink-muted">
              {mentorText("questionList")}{" "}
            </p>
            <nav
              aria-label={mentorText("previewQuestionNavigation")}
              className="grid max-h-52 grid-cols-4 gap-1.5 overflow-auto p-0.5"
            >
              {draft.questions.map((q, i) => {
                const val = previewValues[q.id];
                const isAnswered = Boolean(val && val.trim().length > 0);
                const isCorrect = matchesExerciseAnswer(
                  q.kind,
                  val ?? "",
                  q.acceptedAnswers,
                );

                let badgeClass = "border-line hover:bg-brand-50 text-ink";
                if (i === selected) {
                  badgeClass =
                    "border-brand-700 bg-brand-700 text-white font-bold ring-2 ring-brand-300 ring-offset-1";
                } else if (practiceMode && isAnswered && isCorrect !== null) {
                  badgeClass = isCorrect
                    ? "border-emerald-300 bg-emerald-50 text-emerald-800 font-bold"
                    : "border-rose-300 bg-rose-50 text-rose-800 font-bold";
                } else if (isAnswered) {
                  badgeClass = "border-green-300 bg-green-50 text-green-800";
                }

                return (
                  <button
                    key={q.id}
                    type="button"
                    aria-label={mentorText("previewQuestionNumber", {
                      number: i + 1,
                    })}
                    aria-current={i === selected ? "step" : undefined}
                    onClick={() => {
                      setSelected(i);
                      setPageNumber(q.sourcePage);
                    }}
                    className={cn(
                      "grid min-h-10 w-full place-items-center rounded-xl border text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700 transition-colors cursor-pointer",
                      badgeClass,
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </nav>
            <p className="text-[11px] text-ink-muted text-center leading-tight">
              {practiceMode
                ? mentorText("practiceModeInstantFeedback")
                : mentorText("previewOnlyAnswersAreNotSubmitted")}
            </p>
          </aside>
          <section
            aria-label={mentorText("previewCurrentQuestion")}
            className="min-w-0 space-y-4"
          >
            {question ? (
              <div key={question.id}>
                {question.audio && (
                  <ExerciseAudioPlayer
                    key={question.audio.storageKey}
                    assignmentId={data.assignmentId}
                    storageKey={question.audio.storageKey}
                  />
                )}
                {question.image && (
                  <SourceCropPreview
                    src={
                      data.pages.find((p) => p.number === question.image!.page)
                        ?.imageUrl ?? ""
                    }
                    naturalSize={
                      data.pages.find((p) => p.number === question.image!.page)
                        ?.method === "docx-image"
                    }
                    {...question.image}
                  />
                )}
                <AnswerQuestion
                  number={selected + 1}
                  {...question}
                  value={previewValues[question.id] ?? ""}
                  onChange={(value) =>
                    setPreviewValues((v) => ({ ...v, [question.id]: value }))
                  }
                  multiline={question.kind === "Essay"}
                  fillBlank={question.kind === "FillBlank"}
                  multipleChoice={question.kind === "MultipleChoice"}
                  practiceMode={practiceMode}
                  acceptedAnswers={question.acceptedAnswers}
                  explanation={question.explanation}
                  showAnswerKey={Boolean(revealedQuestions[question.id])}
                />
              </div>
            ) : (
              <p className="rounded-xl border border-line bg-surface p-5 text-sm text-ink-muted">
                {mentorText("returnToEditingToAddAQuestion")}{" "}
              </p>
            )}
          </section>
        </div>
      ) : editorTab === "aiFeedback" ? (
        <ExerciseAiFeedbackListView
          assignmentId={data.assignmentId}
          draft={draft}
          readOnly={busy || writeBlocked}
          exerciseStatus={data.status}
          onEnsureSaved={ensureSavedForFeedback}
        />
      ) : (
        <div
          className={cn(
            "grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:gap-6",
            showSource &&
              "2xl:grid-cols-[minmax(0,240px)_minmax(0,1fr)_minmax(0,0.85fr)]",
          )}
        >
          <aside
            aria-label={mentorText("teacherQuestionControls")}
            className="min-w-0 space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold">
                {question
                  ? mentorText("questionPositionOf", {
                      number: selected + 1,
                      total: draft.questions.length,
                    })
                  : mentorText("questions2")}
              </h2>
            </div>
            <p className="text-sm text-ink-muted">
              {question
                ? questionKinds().find((kind) => kind.value === question.kind)
                    ?.label
                : mentorText("addYourFirstQuestion")}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowLeft}
                disabled={busy || selected === 0}
                onClick={() => {
                  setSelected(selected - 1);
                  setPageNumber(draft.questions[selected - 1].sourcePage);
                }}
              >
                {mentorText("previous")}{" "}
              </Button>
              <Button
                size="sm"
                aria-label={mentorText("nextQuestion")}
                variant="secondary"
                icon={ArrowRight}
                disabled={busy || selected >= draft.questions.length - 1}
                onClick={() => {
                  setSelected(selected + 1);
                  setPageNumber(draft.questions[selected + 1].sourcePage);
                }}
              >
                {mentorText("next")}{" "}
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4">
              <p className="text-sm font-semibold">
                {mentorText("questionList")}
              </p>
              {checkCount > 0 && (
                <button
                  type="button"
                  aria-pressed={onlyNeedsCheck}
                  onClick={() => setOnlyNeedsCheck((value) => !value)}
                  className={cn(
                    "min-h-8 rounded-lg border px-2 text-xs font-semibold",
                    onlyNeedsCheck
                      ? "border-amber-400 bg-amber-50 text-amber-900"
                      : "border-line text-ink-muted hover:border-amber-300",
                  )}
                >
                  {mentorText("exerciseFilterNeedsCheck", {
                    count: checkCount,
                  })}
                </button>
              )}
            </div>
            <nav
              aria-label={mentorText("teacherQuestionNavigation")}
              className="grid max-h-72 grid-cols-4 gap-2 overflow-auto p-1"
            >
              {draft.questions.map((q, i) => {
                if (onlyNeedsCheck && !needsCheck(q) && i !== selected)
                  return null;
                const state = answerStatus(q);
                return (
                  <button
                    type="button"
                    key={q.id}
                    aria-label={`${mentorText("questionNumber", { number: i + 1 })} · ${answerStatusLabel(state)}`}
                    title={answerStatusLabel(state)}
                    aria-current={i === selected ? "step" : undefined}
                    disabled={busy}
                    onClick={() => {
                      setSelected(i);
                      setPageNumber(q.sourcePage);
                    }}
                    className={cn(
                      "relative h-10 min-w-10 rounded-lg border px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700",
                      i === selected
                        ? "border-brand-700 bg-brand-700 text-white"
                        : "border-line",
                    )}
                  >
                    {i + 1}
                    {(state === "ai" || state === "missing") && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ring-2 ring-surface",
                          state === "ai" ? "bg-amber-500" : "bg-red-500",
                        )}
                      />
                    )}
                  </button>
                );
              })}
            </nav>
            <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full bg-amber-500"
                  aria-hidden="true"
                />
                {mentorText("answerStatusAi")}
              </span>
              <span className="inline-flex items-center gap-1">
                <span
                  className="h-2 w-2 rounded-full bg-red-500"
                  aria-hidden="true"
                />
                {mentorText("answerStatusMissing")}
              </span>
            </p>
            <Button
              icon={Plus}
              variant="secondary"
              className="w-full"
              disabled={readOnly || busy || draft.questions.length >= 200}
              onClick={add}
            >
              {mentorText("addQuestion")}{" "}
            </Button>
          </aside>
          <section
            aria-label={mentorText("questionEditor")}
            className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8"
          >
            {!question ? (
              <p className="rounded-xl bg-surface-muted p-5 text-sm leading-6">
                {hasSource
                  ? mentorText(
                      "noStructuredQuestionsWereDetectedCheckTheOriginalAndAddEachQuestion",
                    )
                  : mentorText(
                      "addYourFirstQuestionToStartWritingThisExerciseYouCanAlso",
                    )}
              </p>
            ) : (
              <fieldset
                disabled={busy || readOnly}
                className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4"
              >
                {/* Question Top Header & Settings Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line">
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-50 border border-brand-200 text-xs font-bold text-brand-800">
                      {mentorText("question2")} {selected + 1}{" "}
                      {mentorText("of")} {draft.questions.length}
                    </span>
                    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
                      <select
                        aria-label={mentorText("questionType")}
                        className="min-w-0 max-w-full rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink focus:border-brand-700 focus:outline-none"
                        value={question.kind}
                        disabled={readOnly}
                        onChange={(e) => {
                          const kind = e.target.value as QuestionKind;
                          const wasChoice =
                            question.kind === "SingleChoice" ||
                            question.kind === "MultipleChoice";
                          const isChoice =
                            kind === "SingleChoice" ||
                            kind === "MultipleChoice";

                          let newOptions = question.options;
                          let newAccepted = question.acceptedAnswers;

                          if (kind === "TrueFalse") {
                            newOptions = [
                              { id: "true", text: "True" },
                              { id: "false", text: "False" },
                            ];
                            newAccepted = [];
                          } else if (isChoice) {
                            if (!wasChoice || question.options.length === 0) {
                              newOptions = [
                                { id: "A", text: "" },
                                { id: "B", text: "" },
                                { id: "C", text: "" },
                                { id: "D", text: "" },
                              ];
                              newAccepted = [];
                            } else if (
                              kind === "SingleChoice" &&
                              newAccepted.length > 1
                            ) {
                              newAccepted = [newAccepted[0]];
                            }
                          } else {
                            newOptions = [];
                            newAccepted = [];
                          }

                          update({
                            kind,
                            acceptedAnswers: newAccepted,
                            options: newOptions,
                          });
                        }}
                      >
                        {questionKinds().map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-1 bg-surface-muted border border-line rounded-lg px-2.5 py-1 text-xs">
                        <span className="text-ink-muted font-medium">
                          {mentorText("points2")}{" "}
                        </span>
                        <input
                          type="number"
                          aria-label={mentorText("questionPoints")}
                          min="0"
                          max="10000"
                          step="0.1"
                          disabled={readOnly}
                          className="w-12 bg-transparent text-right font-bold text-ink focus:outline-none"
                          value={question.points}
                          onChange={(e) =>
                            update({ points: Number(e.target.value) })
                          }
                        />
                        <span className="text-ink-muted">
                          {mentorText("pts")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        change({
                          ...draft,
                          questions: draft.questions.filter(
                            (_, i) => i !== selected,
                          ),
                        });
                        setSelected(Math.max(0, selected - 1));
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-red-700 hover:bg-red-50 transition-colors px-2 py-1 rounded-lg"
                      title={mentorText("deleteQuestion")}
                    >
                      <Trash2 size={14} />
                      <span>{mentorText("delete")}</span>
                    </button>
                  )}
                </div>

                <Field label={mentorText("questionPromptStem")}>
                  <AutoGrowTextarea
                    className={control}
                    rows={2}
                    maxLength={10000}
                    placeholder={mentorText("enterTheQuestionText")}
                    value={question.prompt}
                    onChange={(e) => update({ prompt: e.target.value })}
                  />
                </Field>

                {(() => {
                  const state = answerStatus(question);
                  const shared = question.context.trim()
                    ? draft.questions.filter(
                        (q) => q.context === question.context,
                      ).length
                    : 0;
                  return (
                    <div className="space-y-2">
                      <div
                        className={cn(
                          "flex flex-wrap items-start gap-2 rounded-xl border p-3 text-sm",
                          answerStatusStyle[state],
                        )}
                      >
                        {state === "ai" ? (
                          <Sparkles
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                        ) : state === "missing" ? (
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <ShieldCheck
                            className="mt-0.5 h-4 w-4 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <p className="font-semibold">
                            {answerStatusLabel(state)}
                          </p>
                          <p className="text-xs leading-5 opacity-90">
                            {state === "ai"
                              ? mentorText("answerStatusAiHelp")
                              : state === "missing"
                                ? mentorText("answerStatusMissingHelp")
                                : state === "source"
                                  ? question.sourceAnswerEvidence
                                    ? mentorText("answerStatusSourceQuote", {
                                        quote: question.sourceAnswerEvidence,
                                      })
                                    : mentorText("answerStatusSourceHelp")
                                  : state === "manual"
                                    ? mentorText(
                                        "theTeacherGradesThisResponseManually",
                                      )
                                    : mentorText("answerStatusCheckedHelp")}
                          </p>
                        </div>
                        {state === "ai" && !readOnly && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => update({ reviewed: true })}
                          >
                            {mentorText("answerStatusConfirm")}
                          </Button>
                        )}
                      </div>
                      {shared > 1 && (
                        <p className="text-xs text-ink-muted">
                          {mentorText("sharedPassageNote", { count: shared })}
                        </p>
                      )}
                    </div>
                  );
                })()}

                <details
                  key={`context-${question.id}`}
                  open={Boolean(question.context)}
                  className="rounded-xl border border-line bg-surface-muted/30 p-3"
                >
                  <summary className="cursor-pointer text-xs font-bold text-ink hover:text-brand-700">
                    {mentorText("passageInstructionsContextOptional")}{" "}
                  </summary>
                  <div className="mt-2.5">
                    <AutoGrowTextarea
                      aria-label={mentorText(
                        "passageContextSharedInstructions",
                      )}
                      className={control}
                      rows={3}
                      maxLength={30000}
                      placeholder={mentorText(
                        "optionalReadingPassageOrContextThatAppearsAboveThisQuestion",
                      )}
                      value={question.context}
                      onChange={(e) => update({ context: e.target.value })}
                    />
                  </div>
                </details>

                {question.options.length > 0 && (
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-ink">
                        {mentorText("answerOptionsCorrectKey")}{" "}
                      </span>
                      <span className="text-ink-muted">
                        {question.kind === "MultipleChoice"
                          ? mentorText("checkAllCorrectOptionsMultipleAllowed")
                          : mentorText(
                              "selectTheRadioButtonForTheCorrectAnswer",
                            )}
                      </span>
                    </div>
                  </div>
                )}

                {question.options.map((option, index) => {
                  const isChecked =
                    question.kind === "MultipleChoice"
                      ? question.acceptedAnswers.includes(option.id)
                      : question.acceptedAnswers[0] === option.id;

                  return (
                    <div
                      key={option.id}
                      className={cn(
                        "flex items-center gap-3 rounded-xl border p-2.5 transition-all shadow-2xs",
                        isChecked
                          ? "border-emerald-300 bg-emerald-50/70"
                          : "border-line bg-surface hover:border-brand-200",
                      )}
                    >
                      <div className="flex items-center gap-2 shrink-0">
                        {question.kind === "MultipleChoice" ? (
                          <input
                            aria-label={mentorText("correctOption", {
                              id: option.id,
                            })}
                            type="checkbox"
                            className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                            checked={isChecked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? [...question.acceptedAnswers, option.id]
                                : question.acceptedAnswers.filter(
                                    (id) => id !== option.id,
                                  );
                              update({ acceptedAnswers: next });
                            }}
                          />
                        ) : (
                          <input
                            aria-label={mentorText("correctOption", {
                              id: option.id,
                            })}
                            type="radio"
                            className="h-4 w-4 accent-emerald-600 cursor-pointer"
                            name={`correct-option-${question.id}`}
                            checked={isChecked}
                            onChange={() =>
                              update({ acceptedAnswers: [option.id] })
                            }
                          />
                        )}
                        <span
                          className={cn(
                            "w-6 text-center text-xs font-bold",
                            isChecked ? "text-emerald-800" : "text-ink-muted",
                          )}
                        >
                          {option.id}.
                        </span>
                      </div>

                      <AutoGrowTextarea
                        aria-label={mentorText("optionText", { id: option.id })}
                        className={cn(
                          control,
                          isChecked ? "bg-white border-emerald-200" : "",
                        )}
                        value={option.text}
                        rows={1}
                        maxLength={5000}
                        placeholder={mentorText("optionTextPlaceholder", {
                          id: option.id,
                        })}
                        onChange={(e) =>
                          update({
                            options: question.options.map((o, i) =>
                              i === index ? { ...o, text: e.target.value } : o,
                            ),
                          })
                        }
                      />

                      {(question.kind === "SingleChoice" ||
                        question.kind === "MultipleChoice") &&
                        !readOnly && (
                          <button
                            type="button"
                            className="p-1.5 rounded-lg text-ink-muted hover:text-red-700 hover:bg-red-50 transition-colors shrink-0"
                            title={mentorText("deleteOption", {
                              id: option.id,
                            })}
                            onClick={() =>
                              update({
                                options: question.options.filter(
                                  (_, i) => i !== index,
                                ),
                                acceptedAnswers:
                                  question.acceptedAnswers.filter(
                                    (id) => id !== option.id,
                                  ),
                              })
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                    </div>
                  );
                })}

                {(question.kind === "SingleChoice" ||
                  question.kind === "MultipleChoice") &&
                  question.options.length < 8 &&
                  !readOnly && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Plus}
                      className="justify-self-start text-xs font-bold text-brand-700"
                      onClick={() => {
                        const nextId = nextChoiceOptionId(question.options);
                        if (!nextId) return;
                        update({
                          options: [
                            ...question.options,
                            { id: nextId, text: "" },
                          ],
                        });
                      }}
                    >
                      {mentorText("addOption")}{" "}
                    </Button>
                  )}

                {question.kind === "ShortAnswer" && (
                  <Field
                    label={mentorText("acceptedAnswersOnePerLine")}
                    hint={mentorText(
                      "caseAndPunctuationMatterAddAllAcceptedVariantsHere",
                    )}
                  >
                    <AutoGrowTextarea
                      className={control}
                      rows={3}
                      value={question.acceptedAnswers.join("\n")}
                      onChange={(e) =>
                        update({ acceptedAnswers: e.target.value.split("\n") })
                      }
                    />
                  </Field>
                )}

                <Field
                  label={mentorText("explanationField")}
                  hint={mentorText("explanationFieldHint")}
                >
                  <AutoGrowTextarea
                    className={control}
                    rows={2}
                    maxLength={10000}
                    value={question.explanation ?? ""}
                    onChange={(e) =>
                      update({ explanation: e.target.value || null })
                    }
                  />
                </Field>

                {question.image && (
                  <div className="rounded-lg bg-brand-50 p-3 text-sm">
                    {mentorText("imageContextSelectedFromPage")}{" "}
                    {question.image.page}
                    {mentorText("cropGuidance")}
                    <Button
                      variant="ghost"
                      onClick={() => update({ image: null })}
                    >
                      {mentorText("removeImage")}{" "}
                    </Button>
                  </div>
                )}
              </fieldset>
            )}
            {question && (
              <ExerciseAudioControl
                key={question.id}
                assignmentId={data.assignmentId}
                audio={question.audio}
                disabled={busy || writeBlocked}
                readOnly={readOnly}
                onChange={(audio) => update({ audio })}
                onBusyChange={setBusy}
              />
            )}
          </section>
          <section
            id="exercise-source"
            className={cn(
              "min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4 lg:col-start-2 2xl:col-start-3 2xl:row-start-1 2xl:sticky 2xl:top-24",
              !showSource && "hidden",
            )}
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-bold">{mentorText("sourceComparison")}</h2>
              {data.sourceUrl && (
                <a
                  href={data.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-brand-700 underline"
                >
                  {mentorText("downloadOriginal")}{" "}
                </a>
              )}
              <select
                aria-label={mentorText("sourcePageOrSection")}
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value))}
                className="rounded-lg border border-line p-2"
              >
                {data.pages.map((p) => (
                  <option key={p.number} value={p.number}>
                    {p.method === "docx-image"
                      ? mentorText("embeddedWordImage", { number: p.number })
                      : `${isWordSource || p.method.startsWith("docx-") ? mentorText("wordSection") : mentorText("page")} ${p.number}`}
                  </option>
                ))}
              </select>
            </div>
            {page && (
              <>
                {page.imageUrl ? (
                  <div className="space-y-2">
                    {page.method === "docx-image" && question && !readOnly && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={busy}
                        onClick={() =>
                          update({
                            sourcePage: page.number,
                            image: {
                              page: page.number,
                              x: 0,
                              y: 0,
                              width: 1,
                              height: 1,
                            },
                          })
                        }
                      >
                        {mentorText("useWordImage")}
                      </Button>
                    )}
                    <div className="max-h-[70vh] overflow-auto rounded-lg border border-line">
                      <div
                        className="relative touch-none select-none"
                        onPointerDown={(e) => {
                          // Cropping needs page images, which AI import does not produce; only whole Word images attach.
                          if (
                            question &&
                            !readOnly &&
                            !busy &&
                            page.method !== "docx-image" &&
                            page.imageUrl
                          ) {
                            drag.current = point(e);
                            e.currentTarget.setPointerCapture(e.pointerId);
                          }
                        }}
                        onPointerUp={endCrop}
                        onPointerCancel={() => {
                          drag.current = null;
                        }}
                      >
                        <img
                          src={page.imageUrl}
                          alt={mentorText(
                            page.method === "docx-image"
                              ? "embeddedWordImage"
                              : "originalPdfPage",
                            {
                              number: page.number,
                            },
                          )}
                          draggable={false}
                          className="block w-full"
                        />
                        {imageRegion && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute border-2 border-brand-600 bg-blue-200/20"
                            style={{
                              left: `${imageRegion.x * 100}%`,
                              top: `${imageRegion.y * 100}%`,
                              width: `${imageRegion.width * 100}%`,
                              height: `${imageRegion.height * 100}%`,
                            }}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    data-source-scroll
                    className="relative max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-lg border border-line p-4 text-sm leading-7"
                  >
                    <p className="mb-3 text-xs text-ink-muted">
                      {page.method === "docx-manual"
                        ? mentorText(
                            "textOnlyPreviewCheckTheOriginalWordLayout",
                          )
                        : page.method === "doc-manual"
                          ? mentorText("noTextExtractedOpenTheOriginalWordFile")
                          : mentorText(
                              "extractedTextDownloadOriginalForLayout",
                            )}
                    </p>
                    {(() => {
                      const text = page.text
                        .replaceAll("<answer-mark>", mentorText("answerMarker"))
                        .replaceAll("</answer-mark>", "】");
                      if (page.method === "docx-manual")
                        return <span>{text}</span>;
                      const match =
                        question && question.sourcePage === page.number
                          ? findInSource(text, question.prompt)
                          : null;
                      if (!match) return <ExerciseText text={text} />;
                      return (
                        <>
                          <ExerciseText text={text.slice(0, match[0])} />
                          <mark
                            ref={(node) => {
                              if (node && sourceMatch.current !== node) {
                                sourceMatch.current = node;
                                // Scroll only the source box, never the page, so the editor stays in view.
                                const box = node.closest<HTMLElement>(
                                  "[data-source-scroll]",
                                );
                                if (box)
                                  box.scrollTop = Math.max(
                                    0,
                                    node.offsetTop - box.clientHeight / 3,
                                  );
                              }
                            }}
                            className="rounded bg-amber-200/70 px-0.5 text-ink"
                          >
                            {text.slice(match[0], match[1])}
                          </mark>
                          <ExerciseText text={text.slice(match[1])} />
                        </>
                      );
                    })()}
                  </div>
                )}
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">
                    {mentorText("importDetails")}{" "}
                    {page.warnings.length > 0
                      ? mentorText("warningCountSuffix", {
                          count: page.warnings.length,
                        })
                      : ""}
                  </summary>
                  <ul className="my-3 list-disc space-y-1 pl-5 text-amber-800">
                    {page.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-muted p-3 font-sans">
                    {page.text || mentorText("noRecognizedText")}
                  </pre>
                </details>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
