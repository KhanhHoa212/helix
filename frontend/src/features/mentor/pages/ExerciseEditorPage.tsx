import { useRef, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { useUnsavedChanges } from "@/shared/hooks/useUnsavedChanges";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ArrowLeft, Check, Eye, Plus, Save, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button, Field, PageHeader } from "@/components/ui";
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
  async function upload(file?: File) {
    if (!file || busy) return;
    if (
      !/\.(pdf|docx)$/i.test(file.name) ||
      file.size > 50 * 1024 * 1024 ||
      file.size === 0
    ) {
      toast.error("Choose a nonempty PDF or Word .docx file, up to 50 MiB.");
      return;
    }
    if (/\.pdf$/i.test(file.name) && !query.data?.configured) {
      toast.error(
        "PDF conversion is unavailable. You can still import Word .docx.",
      );
      return;
    }
    setBusy(true);
    try {
      await exercisesApi.import(id, file, setProgress);
      await query.refetch();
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
      <Link
        to="/mentor/assignments"
        className="inline-flex items-center gap-2 text-sm text-brand-700"
      >
        <ArrowLeft size={16} /> Assignments
      </Link>
      <PageHeader
        title={data.title}
        description="Import PDF / Word → Compare with source → Approve questions and answers → Publish to the class."
      />
      {query.error && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          Unable to refresh status. Your edits have been preserved.
        </p>
      )}
      {!data.configured && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          PDF conversion is unavailable. Text-based Word .docx files can still
          be imported without OCR.
        </p>
      )}
      {data.status === "none" && (
        <section className="grid min-w-0 grid-cols-1 justify-items-center gap-4 rounded-2xl border-2 border-dashed border-line bg-surface p-4 text-center sm:p-12">
          <Upload size={36} className="text-brand-700" />
          <h2 className="text-xl font-bold">
            Convert PDF / Word into an online exercise
          </h2>
          <p className="max-w-xl text-sm leading-6 text-ink-muted">
            Maximum 50 MiB. Word .docx supports numbered questions with Answer:
            B, an ANSWER KEY section, or cyan-highlighted option labels in the
            Hope School format. Start explanations with Explanation:. Bold,
            underlined text and other colors are not treated as answer keys.
            Legacy .doc, Word tables, drawings and formulas are unsupported.
            Always compare with the source before approval.
          </p>
          <label className="grid w-full min-w-0 max-w-xl gap-2 text-sm font-semibold">
            Choose a PDF or Word .docx exercise (optional answer key)
            <input
              type="file"
              className="min-w-0 w-full max-w-full text-sm"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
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
              (!data.configured &&
                !data.sourceName?.toLowerCase().endsWith(".docx"))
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
        </div>
      )}
      {["review", "approved"].includes(data.status) && (
        <Editor
          key={id}
          data={data}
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
  onSaved,
}: {
  data: ExerciseReview;
  onSaved: () => Promise<ExerciseReview>;
}) {
  const [draft, setDraft] = useState<ExerciseDraft>(data.draft);
  const [baseVersion, setBaseVersion] = useState(data.updatedAt);
  const [pageNumber, setPageNumber] = useState(1);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const [message, setMessage] = useState("");
  const [previewValues, setPreviewValues] = useState<Record<string, string>>(
    {},
  );
  const drag = useRef<[number, number] | null>(null);
  const readOnly = data.assignmentStatus !== "Draft";
  const question = draft.questions[selected];
  const page = data.pages.find((p) => p.number === pageNumber);
  const total = draft.questions.reduce((sum, q) => sum + q.points, 0);
  const navigation = useUnsavedChanges(dirty || busy);
  function change(next: ExerciseDraft) {
    setDraft(next);
    setDirty(true);
    setMessage("");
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
      kind: "SingleChoice",
      prompt: "",
      context: "",
      options: [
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
  async function save(approve: boolean) {
    if (busy || readOnly) return;
    setBusy(true);
    setMessage("");
    try {
      await exercisesApi.save(data.assignmentId, baseVersion!, draft, approve);
      const refreshed = await onSaved();
      setBaseVersion(refreshed.updatedAt);
      setDraft(refreshed.draft);
      setDirty(false);
      toast.success(
        approve
          ? "Exercise approved. Return to assignments to publish it."
          : "Draft saved; not yet published.",
      );
    } catch (error) {
      const normalized = normalizeApiError(error);
      setMessage(
        [
          normalized.message,
          ...Object.values(normalized.fieldErrors).flat(),
        ].join("\n"),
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
      setMessage("");
      setConfirmReload(false);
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
        <div>
          <strong>
            {draft.questions.length} questions · {total.toFixed(2)} /{" "}
            {data.maxScore} points
          </strong>
          <p className="text-xs text-ink-muted">
            {data.sourceName} · {draft.reviewedPages.length}/{data.pages.length}{" "}
            source sections reviewed ·{" "}
            {dirty
              ? "Unsaved changes"
              : data.status === "approved"
                ? "Approved"
                : "Unapproved draft"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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
            disabled={busy || readOnly}
            onClick={() => void save(false)}
          >
            Save draft
          </Button>
          <Button
            icon={Check}
            disabled={busy || readOnly}
            onClick={() => void save(true)}
          >
            {busy ? "Saving…" : "Approve exercise"}
          </Button>
        </div>
      </div>
      <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
        Check all text, passages, option order, illustrations and answer keys.
        OCR may misread or omit questions. Add missing questions manually; only
        mark them reviewed after comparison. For PDF, drag on the source image
        to preserve illustrations or passages without including answers. For
        Word, download the original to check layout and preserve
        &lt;u&gt;…&lt;/u&gt; tags for underlined text.
      </p>
      {message && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {message}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {data.updatedAt !== baseVersion && (
          <p role="alert">
            The saved version has changed. Your edits are preserved; compare
            before reloading.
          </p>
        )}
        <Button
          variant="secondary"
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
        <div className="mx-auto max-w-3xl space-y-5">
          {draft.questions.map((q, i) => (
            <div key={q.id}>
              {q.image && (
                <SourceCropPreview
                  src={
                    data.pages.find((p) => p.number === q.image!.page)
                      ?.imageUrl ?? ""
                  }
                  {...q.image}
                />
              )}
              <AnswerQuestion
                number={i + 1}
                {...q}
                value={previewValues[q.id] ?? ""}
                onChange={(value) =>
                  setPreviewValues((v) => ({ ...v, [q.id]: value }))
                }
                multiline={q.kind === "Essay"}
              />
            </div>
          ))}
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          <section className="min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4 xl:sticky xl:top-24">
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
                    {p.method === "docx-native" ? "Word section" : "Page"}{" "}
                    {p.number}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  disabled={readOnly || busy}
                  checked={draft.reviewedPages.includes(pageNumber)}
                  onChange={(e) =>
                    change({
                      ...draft,
                      reviewedPages: e.target.checked
                        ? [...draft.reviewedPages, pageNumber]
                        : draft.reviewedPages.filter((p) => p !== pageNumber),
                    })
                  }
                />
                I have reviewed this source section
              </label>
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
                    <p className="mb-3 font-semibold text-amber-800">
                      Extracted Word text, not an image of the original page.
                      Download the source to compare layout.
                    </p>
                    <ExerciseText
                      text={page.text
                        .replaceAll("<answer-mark>", "【Answer marker: ")
                        .replaceAll("</answer-mark>", "】")}
                    />
                  </div>
                )}
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">
                    Extracted text and warnings ({page.method})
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
          <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold">Question editor</h2>
              <Button
                icon={Plus}
                variant="secondary"
                disabled={readOnly || busy || draft.questions.length >= 200}
                onClick={add}
              >
                Add question
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {draft.questions.map((q, i) => (
                <button
                  type="button"
                  key={q.id}
                  onClick={() => {
                    setSelected(i);
                    setPageNumber(q.sourcePage);
                  }}
                  className={cn(
                    "h-9 min-w-9 rounded-lg border px-2 text-sm",
                    i === selected
                      ? "border-brand-700 bg-brand-700 text-white"
                      : q.reviewed
                        ? "border-green-300 bg-green-50"
                        : "border-line",
                  )}
                >
                  {i + 1}
                  {q.reviewed ? " ✓" : ""}
                </button>
              ))}
            </div>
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
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                <Field label="Question">
                  <textarea
                    className={control}
                    rows={3}
                    maxLength={10000}
                    value={question.prompt}
                    onChange={(e) => update({ prompt: e.target.value })}
                  />
                </Field>
                <Field label="Passage / context / shared instructions">
                  <textarea
                    className={control}
                    rows={4}
                    maxLength={30000}
                    value={question.context}
                    onChange={(e) => update({ context: e.target.value })}
                  />
                </Field>
                {question.options.map((option, index) => (
                  <div key={option.id} className="flex items-center gap-2">
                    <input
                      aria-label={`Correct answer: option ${index + 1}`}
                      type="radio"
                      name="correct-option"
                      checked={question.acceptedAnswers[0] === option.id}
                      onChange={() => update({ acceptedAnswers: [option.id] })}
                    />
                    <textarea
                      aria-label={`Option text ${index + 1}`}
                      className={control}
                      value={option.text}
                      rows={2}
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
                        onClick={() =>
                          update({
                            options: question.options.filter(
                              (_, i) => i !== index,
                            ),
                            acceptedAnswers: [],
                          })
                        }
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                ))}
                {question.kind === "SingleChoice" &&
                  question.options.length < 8 && (
                    <Button
                      variant="secondary"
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
                    <textarea
                      className={control}
                      rows={3}
                      value={question.acceptedAnswers.join("\n")}
                      onChange={(e) =>
                        update({ acceptedAnswers: e.target.value.split("\n") })
                      }
                    />
                  </Field>
                )}
                {question.kind === "Essay" && (
                  <p className="text-sm text-ink-muted">
                    Essay questions are graded by the teacher, not
                    automatically.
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
                {question.sourceAnswerEvidence && (
                  <p
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"
                    role="note"
                  >
                    <strong>Answer evidence from source:</strong>{" "}
                    {question.sourceAnswerEvidence}
                    <br />
                    This is detected source evidence, not a guarantee that the
                    original answer is correct. Compare the current options
                    before approval.
                  </p>
                )}
                <Field label="Answer explanation (teachers only)">
                  <textarea
                    className={control}
                    rows={2}
                    maxLength={10000}
                    value={question.explanation ?? ""}
                    onChange={(e) => update({ explanation: e.target.value })}
                  />
                </Field>
                <label className="flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={question.reviewed}
                    onChange={(e) =>
                      change({
                        ...draft,
                        questions: draft.questions.map((q, i) =>
                          i === selected
                            ? { ...q, reviewed: e.target.checked }
                            : q,
                        ),
                      })
                    }
                  />
                  I have reviewed this question: complete text/context/images,
                  correct options and answer key, and no answers exposed in the
                  student content.
                </label>
                <Button
                  variant="ghost"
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
              </fieldset>
            )}
            <Field
              label="Exercise coverage and exclusions"
              hint="Specify the assigned exercises/pages and explain excluded answer pages or other content."
            >
              <textarea
                disabled={readOnly || busy}
                className={control}
                rows={3}
                maxLength={10000}
                value={draft.coverageNotes}
                onChange={(e) =>
                  change({ ...draft, coverageNotes: e.target.value })
                }
              />
            </Field>
          </section>
        </div>
      )}
    </div>
  );
}
