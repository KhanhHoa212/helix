import { useRef, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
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
  Settings2,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Field, PageHeader } from "@/components/ui";
import AutoGrowTextarea from "@/components/ui/AutoGrowTextarea";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import AnswerQuestion from "@/components/common/AnswerQuestion";
import SourceCropPreview from "@/components/common/SourceCropPreview";
import ExerciseText from "@/components/common/ExerciseText";
import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import { cropRegion, editQuestion } from "@/features/exercises/model";
import type {
  ExerciseDraft,
  ExerciseQuestion,
  ExerciseReview,
  QuestionKind,
} from "@/features/exercises/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

const control = "w-full rounded-lg border border-line bg-surface p-2.5 text-sm";
const kinds: { value: QuestionKind; label: string }[] = [
  { value: "SingleChoice", label: "Single choice" },
  { value: "TrueFalse", label: "True / False" },
  { value: "ShortAnswer", label: "Short answer" },
  { value: "Essay", label: "Essay" },
  { value: "FillBlank", label: "Fill in the blanks" },
];

export default function ExerciseEditorPage() {
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const cache = useQueryClient();
  const query = useQuery({
    queryKey: ["exercise-review", id],
    queryFn: ({ signal }) => exercisesApi.review(id, signal),
    refetchInterval: (q) =>
      ["queued", "processing"].includes(q.state.data?.status ?? "")
        ? 3000
        : false,
  });
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [replacement, setReplacement] = useState<File | null>(null);
  async function upload(file?: File, expectedUpdatedAt?: string) {
    if (!file || busy) return;
    if (
      !/\.(pdf|docx|doc)$/i.test(file.name) ||
      file.size > 50 * 1024 * 1024 ||
      file.size === 0
    ) {
      toast.error("Choose a nonempty PDF or Word file, up to 50 MiB.");
      return;
    }
    if (/\.pdf$/i.test(file.name) && !query.data?.configured) {
      toast.error(
        "PDF conversion is unavailable. You can still import Word files.",
      );
      return;
    }
    setBusy(true);
    try {
      await exercisesApi.import(id, file, setProgress, expectedUpdatedAt);
      await query.refetch();
      setReplacement(null);
      toast.success("File received. Conversion is running in the background.");
    } catch (error) {
      toast.error(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending) return <LoadingState label="Loading exercise editor…" />;
  if (!query.data)
    return (
      <ErrorState
        error={normalizeApiError(query.error)}
        onRetry={() => void query.refetch()}
      />
    );
  const data = query.data;
  return (
    <div className="space-y-6">
      <ConfirmDialog
        open={replacement !== null}
        title="Replace exercise file?"
        description="The current questions and answer key will be replaced after the new file uploads. This cannot be undone."
        confirmLabel="Replace file"
        cancelLabel="Keep current file"
        helpText=""
        busy={busy}
        onCancel={() => setReplacement(null)}
        onConfirm={() =>
          void upload(replacement ?? undefined, data.updatedAt ?? undefined)
        }
      />
      <Link
        to="/mentor/assignments"
        className="inline-flex items-center gap-2 text-sm text-brand-700"
      >
        <ArrowLeft size={16} /> Assignments
      </Link>
      <PageHeader title={data.title} />
      {query.error && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          Unable to refresh status. Your edits have been preserved.
        </p>
      )}
      {!data.configured && data.status === "none" && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          Word import is available. PDF conversion is currently unavailable.
        </p>
      )}
      {data.status === "none" && (
        <section className="grid min-w-0 grid-cols-1 justify-items-center gap-4 rounded-2xl border-2 border-dashed border-line bg-surface p-4 text-center sm:p-12">
          <Upload size={36} className="text-brand-700" />
          <h2 className="text-xl font-bold">Upload your exercise</h2>
          <p className="text-sm text-ink-muted">PDF or Word · Up to 50 MiB</p>
          <details className="max-w-xl text-left text-sm leading-6 text-ink-muted">
            <summary className="cursor-pointer text-center font-semibold">
              Supported file formats
            </summary>
            <p className="mt-2">
              Supported DOCX layouts produce editable questions. Other DOCX and
              older .doc files stay private as sources; add their questions
              manually. PDF conversion requires OCR.
            </p>
          </details>
          <label className="grid w-full min-w-0 max-w-xl gap-2 text-sm font-semibold">
            Choose a PDF or Word exercise
            <input
              type="file"
              className="min-w-0 w-full max-w-full text-sm"
              accept=".pdf,.docx,.doc,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/msword"
              disabled={busy || data.assignmentStatus !== "Draft"}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                void upload(file);
              }}
            />
          </label>
          {busy && <p role="status">Uploading: {progress}%</p>}
          <a
            href="/templates/helix-exercise-template.docx"
            download
            className="text-sm font-semibold text-brand-700 underline"
          >
            Download the teacher Word template
          </a>
        </section>
      )}
      {["queued", "processing"].includes(data.status) && (
        <LoadingState
          label={
            data.status === "queued"
              ? "Queued for conversion…"
              : "Processing the document. You can leave and return later."
          }
        />
      )}
      {data.status === "failed" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-6">
          <p role="alert">{data.failure}</p>
          <Button
            disabled={
              busy ||
              (!data.configured && !/\.docx?$/i.test(data.sourceName ?? ""))
            }
            onClick={async () => {
              setBusy(true);
              try {
                await exercisesApi.retry(id, data.updatedAt!);
                await query.refetch();
              } catch (error) {
                toast.error(normalizeApiError(error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Retry conversion
          </Button>
          {data.assignmentStatus === "Draft" && (
            <label className="ml-3 inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-brand-700">
              <Upload size={16} /> Choose another Word/PDF file
              <input
                type="file"
                className="sr-only"
                accept=".pdf,.docx,.doc"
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
      {["review", "approved"].includes(data.status) && (
        <Editor
          key={id}
          data={data}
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
  onReplace,
  onSaved,
}: {
  data: ExerciseReview;
  onReplace: (file: File) => void;
  onSaved: () => Promise<ExerciseReview>;
}) {
  const [draft, setDraft] = useState<ExerciseDraft>(data.draft);
  const [baseVersion, setBaseVersion] = useState(data.updatedAt);
  const [pageNumber, setPageNumber] = useState(1);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [message, setMessage] = useState("");
  const [syncError, setSyncError] = useState(false);
  const [previewValues, setPreviewValues] = useState<Record<string, string>>(
    {},
  );
  const drag = useRef<[number, number] | null>(null);
  const readOnly = data.assignmentStatus !== "Draft";
  const manualWordLayout = ["docx-manual", "doc-manual"].includes(
    data.pages[0]?.method ?? "",
  );
  const needsManualQuestions =
    /\.docx?$/i.test(data.sourceName ?? "") &&
    (manualWordLayout || draft.questions.length === 0);
  const question = draft.questions[selected];
  const page = data.pages.find((p) => p.number === pageNumber);
  const navigation = useUnsavedChanges(dirty || busy);
  function change(next: ExerciseDraft) {
    setDraft(next);
    setDirty(true);
    if (!syncError) {
      setMessage("");
    }
  }
  function update(changes: Partial<ExerciseQuestion>) {
    change({
      ...draft,
      questions: draft.questions.map((q, i) =>
        i === selected ? editQuestion(q, changes) : q,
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
  async function save() {
    if (busy || readOnly || syncError) return;
    setBusy(true);
    setMessage("");
    try {
      await exercisesApi.save(data.assignmentId, baseVersion!, draft, false);
      setDirty(false);
    } catch (error) {
      const normalized = normalizeApiError(error);
      setMessage(
        [
          ...new Set(
            [
              normalized.message,
              ...Object.values(normalized.fieldErrors).flat(),
            ]
              .flatMap((text) => text.split(/\r?\n/))
              .map((text) => text.trim())
              .filter(Boolean),
          ),
        ].join("\n"),
      );
      setBusy(false);
      return;
    }

    try {
      const refreshed = await onSaved();
      setBaseVersion(refreshed.updatedAt);
      setDraft(refreshed.draft);
      setSyncError(false);
      toast.success("Questions saved. Publish from Assignments when ready.");
    } catch {
      setSyncError(true);
      setMessage(
        "Questions saved to server, but refreshing the latest status failed. Your current questions are preserved. Click 'Reload saved version' to sync before making further edits.",
      );
      toast.warning(
        "Questions saved to server, but refreshing status failed. Please reload to sync.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function reloadDraft() {
    if (busy) return;
    setBusy(true);
    try {
      const refreshed = await onSaved();
      setDraft(refreshed.draft);
      setBaseVersion(refreshed.updatedAt);
      setSelected(0);
      setDirty(false);
      setSyncError(false);
      setMessage("");
      setConfirmReload(false);
      toast.success("Editor synchronized with latest saved version.");
    } catch (error) {
      setMessage(normalizeApiError(error).message);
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
        title="Reload saved version?"
        description="Unsaved edits will be replaced by the latest saved version."
        confirmLabel="Discard edits and reload"
        cancelLabel="Keep editing"
        helpText=""
        busy={busy}
        onCancel={() => setConfirmReload(false)}
        onConfirm={() => void reloadDraft()}
      />
      <ConfirmDialog
        open={navigation.state === "blocked"}
        title="Leave the editor?"
        description="Unsaved changes will be lost."
        confirmLabel="Leave page"
        cancelLabel="Stay"
        helpText=""
        busy={busy}
        onCancel={() => navigation.state === "blocked" && navigation.reset()}
        onConfirm={() => navigation.state === "blocked" && navigation.proceed()}
      />
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div className="min-w-0">
          <strong>
            {draft.questions.length}{" "}
            {draft.questions.length === 1 ? "question" : "questions"}
          </strong>
          <p className="text-xs text-ink-muted">
            {dirty
              ? "Unsaved changes"
              : data.status === "approved"
                ? "Ready to publish"
                : "Saved draft"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {!readOnly && (
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm font-semibold text-brand-700 hover:bg-brand-50">
              <Upload size={16} /> Replace Word/PDF file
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
            icon={Eye}
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Back to editing" : "Preview questions"}
          </Button>
          <Button
            icon={Save}
            variant="secondary"
            disabled={busy || readOnly || syncError}
            onClick={() => void save()}
          >
            Save questions
          </Button>
        </div>
      </div>
      {syncError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <div>
            <strong>Saved to server, but status refresh failed.</strong>
            <p className="mt-0.5">
              Your edits were stored on the server. Please reload before saving
              again to ensure you have the latest version.
            </p>
          </div>
          <Button
            variant="secondary"
            onClick={() =>
              dirty ? setConfirmReload(true) : void reloadDraft()
            }
            disabled={busy}
          >
            Reload to sync
          </Button>
        </div>
      )}
      {needsManualQuestions && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <strong>
            {draft.questions.length === 0
              ? "No questions were recognized from this Word file."
              : "This Word layout needs manual comparison."}
          </strong>{" "}
          Use the original to add and check every question before publishing.
          {data.sourceUrl && (
            <a
              href={data.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="ml-2 font-semibold underline underline-offset-2"
            >
              Download original
            </a>
          )}
        </div>
      )}
      {message && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {!preview && (
          <Button
            variant="ghost"
            aria-expanded={showSource}
            aria-controls="exercise-source"
            onClick={() => setShowSource(!showSource)}
          >
            {showSource ? "Hide source" : "Compare with source"}
          </Button>
        )}
        {data.updatedAt !== baseVersion && (
          <p role="alert">
            The saved version has changed. Your edits are preserved; compare
            before reloading.
          </p>
        )}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => (dirty ? setConfirmReload(true) : void reloadDraft())}
        >
          Reload saved version
        </Button>
      </div>
      {readOnly && (
        <p className="rounded-xl bg-brand-50 p-4">
          This exercise is published. Questions and answer keys are read-only.
        </p>
      )}
      {preview ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:gap-8">
          <aside
            aria-label="Preview question controls"
            className="min-w-0 space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:p-6"
          >
            <h2 className="text-lg font-bold">
              {question
                ? `Question ${selected + 1} / ${draft.questions.length}`
                : "No questions yet"}
            </h2>
            <p className="text-sm text-ink-muted">
              {question?.options.length
                ? "Choose one answer"
                : "Write your answer"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowLeft}
                disabled={selected === 0}
                onClick={() => {
                  setSelected(selected - 1);
                  setPageNumber(draft.questions[selected - 1].sourcePage);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowRight}
                disabled={selected >= draft.questions.length - 1}
                onClick={() => {
                  setSelected(selected + 1);
                  setPageNumber(draft.questions[selected + 1].sourcePage);
                }}
              >
                Next
              </Button>
            </div>
            <p className="border-t border-line pt-4 text-sm font-semibold">
              Question list
            </p>
            <nav
              aria-label="Preview question navigation"
              className="grid max-h-64 grid-cols-4 gap-2 overflow-auto p-1"
            >
              {draft.questions.map((q, i) => (
                <button
                  key={q.id}
                  type="button"
                  aria-label={`Preview question ${i + 1}`}
                  aria-current={i === selected ? "step" : undefined}
                  onClick={() => {
                    setSelected(i);
                    setPageNumber(q.sourcePage);
                  }}
                  className={cn(
                    "grid min-h-11 place-items-center rounded-lg border text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700",
                    i === selected
                      ? "border-brand-700 bg-brand-700 text-white"
                      : previewValues[q.id]?.trim()
                        ? "border-green-300 bg-green-50 text-green-800"
                        : "border-line hover:bg-brand-50",
                  )}
                >
                  {i + 1}
                </button>
              ))}
            </nav>
            <p className="text-xs text-ink-muted">
              Preview only · Answers are not submitted.
            </p>
          </aside>
          <section
            aria-label="Preview current question"
            className="min-w-0 space-y-4"
          >
            {question ? (
              <div key={question.id}>
                {question.image && (
                  <SourceCropPreview
                    src={
                      data.pages.find((p) => p.number === question.image!.page)
                        ?.imageUrl ?? ""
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
                />
              </div>
            ) : (
              <p className="rounded-2xl border border-line bg-surface p-6">
                Return to editing to add a question.
              </p>
            )}
          </section>
        </div>
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)] lg:gap-8">
          <aside
            aria-label="Teacher question controls"
            className="min-w-0 space-y-5 rounded-2xl border border-line bg-surface p-5 shadow-sm lg:sticky lg:top-24 lg:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-bold">
                {question
                  ? `Question ${selected + 1} of ${draft.questions.length}`
                  : "Questions"}
              </h2>
            </div>
            <p className="text-sm text-ink-muted">
              {question
                ? kinds.find((kind) => kind.value === question.kind)?.label
                : "Add your first question"}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon={ArrowLeft}
                disabled={selected === 0}
                onClick={() => {
                  setSelected(selected - 1);
                  setPageNumber(draft.questions[selected - 1].sourcePage);
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                aria-label="Next question"
                variant="secondary"
                icon={ArrowRight}
                disabled={selected >= draft.questions.length - 1}
                onClick={() => {
                  setSelected(selected + 1);
                  setPageNumber(draft.questions[selected + 1].sourcePage);
                }}
              >
                Next
              </Button>
            </div>
            <p className="border-t border-line pt-4 text-sm font-semibold">
              Question list
            </p>
            <nav
              aria-label="Teacher question navigation"
              className="grid max-h-64 grid-cols-4 gap-2 overflow-auto p-1"
            >
              {draft.questions.map((q, i) => (
                <button
                  type="button"
                  key={q.id}
                  aria-label={`Question ${i + 1}`}
                  aria-current={i === selected ? "step" : undefined}
                  onClick={() => {
                    setSelected(i);
                    setPageNumber(q.sourcePage);
                  }}
                  className={cn(
                    "h-10 min-w-10 rounded-lg border px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-700",
                    i === selected
                      ? "border-brand-700 bg-brand-700 text-white"
                      : "border-line",
                  )}
                >
                  {i + 1}
                </button>
              ))}
            </nav>
            <Button
              icon={Plus}
              variant="secondary"
              className="w-full"
              disabled={readOnly || busy || draft.questions.length >= 200}
              onClick={add}
            >
              Add question
            </Button>
          </aside>
          <section
            aria-label="Question editor"
            className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-sm sm:p-8"
          >
            {!question ? (
              <p className="rounded-xl bg-surface-muted p-5 text-sm leading-6">
                No structured questions were detected. Check the original and
                add each question. Images remain available in the source
                document.
              </p>
            ) : (
              <fieldset
                disabled={busy || readOnly}
                className="grid min-w-0 gap-4"
              >
                <details
                  key={`settings-${question.id}`}
                  className="rounded-lg border border-line p-3"
                >
                  <summary className="cursor-pointer text-sm font-semibold">
                    <Settings2
                      size={16}
                      className="mr-2 inline"
                      aria-hidden="true"
                    />
                    {kinds.find((kind) => kind.value === question.kind)?.label}{" "}
                    · {question.points} points
                  </summary>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Field label="Question type">
                      <select
                        className={control}
                        value={question.kind}
                        onChange={(e) => {
                          const kind = e.target.value as QuestionKind;
                          update({
                            kind,
                            acceptedAnswers: [],
                            options:
                              kind === "TrueFalse"
                                ? [
                                    { id: "true", text: "True" },
                                    { id: "false", text: "False" },
                                  ]
                                : kind === "SingleChoice"
                                  ? [
                                      { id: "A", text: "" },
                                      { id: "B", text: "" },
                                    ]
                                  : [],
                          });
                        }}
                      >
                        {kinds.map((k) => (
                          <option key={k.value} value={k.value}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Points">
                      <input
                        type="number"
                        min="0"
                        max="10000"
                        step="0.01"
                        className={control}
                        value={question.points}
                        onChange={(e) =>
                          update({ points: Number(e.target.value) })
                        }
                      />
                    </Field>
                    <Field label="Source page">
                      <input
                        type="number"
                        min="1"
                        max={data.pages.length}
                        className={control}
                        value={question.sourcePage}
                        onChange={(e) =>
                          update({ sourcePage: Number(e.target.value) })
                        }
                      />
                    </Field>
                  </div>
                </details>
                <Field label="Question">
                  <AutoGrowTextarea
                    className={control}
                    rows={2}
                    maxLength={10000}
                    value={question.prompt}
                    onChange={(e) => update({ prompt: e.target.value })}
                  />
                </Field>
                <details
                  key={`context-${question.id}`}
                  open={question.context ? true : undefined}
                >
                  <summary className="cursor-pointer text-sm font-semibold">
                    Passage / instructions (optional)
                  </summary>
                  <Field label="Passage / context / shared instructions">
                    <AutoGrowTextarea
                      className={control}
                      rows={4}
                      maxLength={30000}
                      value={question.context}
                      onChange={(e) => update({ context: e.target.value })}
                    />
                  </Field>
                </details>
                {question.options.length > 0 && (
                  <p className="text-sm font-semibold">
                    Answers{" "}
                    <span className="font-normal text-ink-muted">
                      · Select the correct one
                    </span>
                  </p>
                )}
                {question.options.map((option, index) => (
                  <div
                    key={option.id}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-2",
                      question.acceptedAnswers[0] === option.id
                        ? "border-green-300 bg-green-50"
                        : "border-line",
                    )}
                  >
                    <input
                      aria-label={`Correct answer: option ${index + 1}`}
                      type="radio"
                      className="h-5 w-5 shrink-0 accent-green-700"
                      name="correct-option"
                      checked={question.acceptedAnswers[0] === option.id}
                      onChange={() => update({ acceptedAnswers: [option.id] })}
                    />
                    <AutoGrowTextarea
                      aria-label={`Option text ${index + 1}`}
                      className={control}
                      value={option.text}
                      rows={1}
                      maxLength={5000}
                      onChange={(e) =>
                        update({
                          options: question.options.map((o, i) =>
                            i === index ? { ...o, text: e.target.value } : o,
                          ),
                        })
                      }
                    />
                    {question.kind === "SingleChoice" && (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Trash2}
                        aria-label={`Delete option ${index + 1}`}
                        onClick={() =>
                          update({
                            options: question.options.filter(
                              (_, i) => i !== index,
                            ),
                            acceptedAnswers: [],
                          })
                        }
                      >
                        <span className="sr-only">
                          Delete option {index + 1}
                        </span>
                      </Button>
                    )}
                  </div>
                ))}
                {question.kind === "SingleChoice" &&
                  question.options.length < 8 && (
                    <Button
                      variant="ghost"
                      icon={Plus}
                      className="justify-self-start"
                      onClick={() =>
                        update({
                          options: [
                            ...question.options,
                            { id: crypto.randomUUID(), text: "" },
                          ],
                        })
                      }
                    >
                      Add option
                    </Button>
                  )}
                {question.kind === "ShortAnswer" && (
                  <Field
                    label="Accepted answers — one per line"
                    hint="Case and punctuation matter; add all accepted variants here."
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
                {(question.kind === "Essay" ||
                  question.kind === "FillBlank") && (
                  <p className="text-sm text-ink-muted">
                    The teacher grades this response manually.
                  </p>
                )}
                {question.image && (
                  <div className="rounded-lg bg-brand-50 p-3 text-sm">
                    Image/context selected from page {question.image.page}.
                    Check that the crop includes all necessary content and does
                    not reveal answers.
                    <Button
                      variant="ghost"
                      onClick={() => update({ image: null })}
                    >
                      Remove image
                    </Button>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
                  <Button
                    variant="ghost"
                    icon={Trash2}
                    className="text-red-700"
                    onClick={() => {
                      change({
                        ...draft,
                        questions: draft.questions.filter(
                          (_, i) => i !== selected,
                        ),
                      });
                      setSelected(Math.max(0, selected - 1));
                    }}
                  >
                    Delete selected question
                  </Button>
                </div>
              </fieldset>
            )}
          </section>
          <section
            id="exercise-source"
            className={cn(
              "min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4 lg:col-start-2",
              !showSource && "hidden",
            )}
          >
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-bold">Source comparison</h2>
              {data.sourceUrl && (
                <a
                  href={data.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-brand-700 underline"
                >
                  Download original
                </a>
              )}
              <select
                aria-label="Source page or section"
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value))}
                className="rounded-lg border border-line p-2"
              >
                {data.pages.map((p) => (
                  <option key={p.number} value={p.number}>
                    {p.method.startsWith("docx-") ? "Word section" : "Page"}{" "}
                    {p.number}
                  </option>
                ))}
              </select>
            </div>
            {page && (
              <>
                {page.imageUrl ? (
                  <div className="max-h-[70vh] overflow-auto rounded-lg border border-line">
                    <div
                      className="relative touch-none select-none"
                      onPointerDown={(e) => {
                        if (question && !readOnly && !busy) {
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
                        alt={`Original PDF page ${page.number}`}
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
                ) : (
                  <div className="max-h-[70vh] overflow-auto whitespace-pre-wrap rounded-lg border border-line p-4 text-sm leading-7">
                    <p className="mb-3 text-xs text-ink-muted">
                      {page.method === "docx-manual"
                        ? "Text-only preview · Check the original Word layout"
                        : page.method === "doc-manual"
                          ? "No text extracted · Open the original Word file"
                          : "Extracted text · Download original for layout"}
                    </p>
                    {page.method === "docx-manual" ? (
                      <span>{page.text}</span>
                    ) : (
                      <ExerciseText
                        text={page.text
                          .replaceAll("<answer-mark>", "【Answer marker: ")
                          .replaceAll("</answer-mark>", "】")}
                      />
                    )}
                  </div>
                )}
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">
                    Import details
                    {page.warnings.length > 0
                      ? ` · ${page.warnings.length} warnings`
                      : ""}
                  </summary>
                  <ul className="my-3 list-disc space-y-1 pl-5 text-amber-800">
                    {page.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-muted p-3 font-sans">
                    {page.text || "No text recognized; check the source image."}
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
