import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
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
  { value: "SingleChoice", label: "Trắc nghiệm" },
  { value: "TrueFalse", label: "Đúng / Sai" },
  { value: "ShortAnswer", label: "Điền đáp án" },
  { value: "Essay", label: "Tự luận" },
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
      toast.error("Chọn PDF hoặc Word .docx không rỗng, tối đa 50 MiB.");
      return;
    }
    if (/\.pdf$/i.test(file.name) && !query.data?.configured) {
      toast.error("OCR chưa được cấu hình. Hiện có thể nhập Word .docx.");
      return;
    }
    setBusy(true);
    try {
      await exercisesApi.import(id, file, setProgress);
      await query.refetch();
      toast.success("Đã nhận file. Hệ thống đang chuyển đổi ở nền.");
    } catch (error) {
      toast.error(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending) return <LoadingState label="Đang tải trình biên tập…" />;
  if (query.error || !query.data)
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
        <ArrowLeft size={16} /> Danh sách bài tập
      </Link>
      <PageHeader
        title={data.title}
        description="Nhập PDF / Word → Đối chiếu nguồn → Duyệt đề và đáp án → Mở bài tập cho lớp."
      />
      {!data.configured && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          OCR chưa được cấu hình nên chưa thể nhập PDF. Word .docx có chữ vẫn
          nhập được, không cần OCR.
        </p>
      )}
      {data.status === "none" && (
        <section className="grid justify-items-center gap-4 rounded-2xl border-2 border-dashed border-line bg-surface p-12 text-center">
          <Upload size={36} className="text-brand-700" />
          <h2 className="text-xl font-bold">
            Chuyển PDF / Word thành bài tập trực tuyến
          </h2>
          <p className="max-w-xl text-sm leading-6 text-ink-muted">
            Tối đa 50 MiB. Word .docx nhận câu hỏi và đáp án từ dòng “Đáp án:
            B”, danh sách ANSWER KEY hoặc nhãn lựa chọn tô cyan theo mẫu Hope
            School. Lời giải phải bắt đầu bằng “Giải Thích:” / “Explanation:”.
            Không suy đáp án từ chữ in đậm, gạch chân hay màu khác. Chưa hỗ trợ
            .doc, bảng/hình/công thức trong Word. Luôn đối chiếu trước khi
            duyệt.
          </p>
          <label className="grid gap-2 text-sm font-semibold">
            Chọn PDF hoặc Word .docx đề bài (có thể kèm đáp án)
            <input
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              disabled={busy || data.assignmentStatus !== "Draft"}
              onChange={(e) => void upload(e.target.files?.[0])}
            />
          </label>
          {busy && <p role="status">Đang tải lên: {progress}%</p>}
          <a
            href="/templates/helix-exercise-template.docx"
            download
            className="text-sm font-semibold text-brand-700 underline"
          >
            Tải mẫu Word chuẩn cho giáo viên
          </a>
        </section>
      )}
      {["queued", "processing"].includes(data.status) && (
        <LoadingState
          label={
            data.status === "queued"
              ? "Đã xếp hàng chuyển đổi…"
              : "Đang đọc tài liệu. Bạn có thể rời trang và quay lại sau."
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
            Thử chuyển đổi lại
          </Button>
        </div>
      )}
      {["review", "approved"].includes(data.status) && (
        <Editor
          key={`${id}-${data.updatedAt}`}
          data={data}
          onSaved={async () => {
            await query.refetch();
            await cache.invalidateQueries({ queryKey: ["assignments"] });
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
  onSaved: () => Promise<void>;
}) {
  const [draft, setDraft] = useState<ExerciseDraft>(data.draft);
  const [pageNumber, setPageNumber] = useState(1);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState("");
  const [previewValues, setPreviewValues] = useState<Record<string, string>>(
    {},
  );
  const drag = useRef<[number, number] | null>(null);
  const readOnly = data.assignmentStatus !== "Draft";
  const question = draft.questions[selected];
  const page = data.pages.find((p) => p.number === pageNumber);
  const total = draft.questions.reduce((sum, q) => sum + q.points, 0);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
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
      await exercisesApi.save(
        data.assignmentId,
        data.updatedAt!,
        draft,
        approve,
      );
      setDirty(false);
      await onSaved();
      toast.success(
        approve
          ? "Đã duyệt đề. Quay lại danh sách để mở bài tập."
          : "Đã lưu bản nháp; chưa xuất bản.",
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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface p-4">
        <div>
          <strong>
            {draft.questions.length} câu · {total.toFixed(2)} / {data.maxScore}{" "}
            điểm
          </strong>
          <p className="text-xs text-ink-muted">
            {data.sourceName} · {draft.reviewedPages.length}/{data.pages.length}{" "}
            phần nguồn đã đối chiếu ·{" "}
            {dirty
              ? "Có thay đổi chưa lưu"
              : data.status === "approved"
                ? "Đã duyệt"
                : "Bản nháp chưa duyệt"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={Eye}
            onClick={() => setPreview(!preview)}
          >
            {preview ? "Quay lại sửa" : "Xem thử câu hỏi"}
          </Button>
          <Button
            icon={Save}
            variant="secondary"
            disabled={busy || readOnly}
            onClick={() => void save(false)}
          >
            Lưu nháp
          </Button>
          <Button
            icon={Check}
            disabled={busy || readOnly}
            onClick={() => void save(true)}
          >
            {busy ? "Đang lưu…" : "Duyệt đề"}
          </Button>
        </div>
      </div>
      <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-900">
        Bắt buộc kiểm tra nội dung, ngữ liệu, thứ tự lựa chọn, hình minh họa và
        đáp án. OCR có thể đọc sai hoặc chưa tách được câu. Thêm thủ công câu
        còn thiếu; không đánh dấu đã duyệt khi chưa đối chiếu. Với PDF, kéo trên
        ảnh gốc để giữ hình/ngữ liệu — vùng này không được chứa đáp án. Với
        Word, tải file gốc để đối chiếu và giữ thẻ &lt;u&gt;…&lt;/u&gt; cho chữ
        gạch chân.
      </p>
      {message && (
        <p
          role="alert"
          className="whitespace-pre-wrap rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {message}
        </p>
      )}
      {readOnly && (
        <p className="rounded-xl bg-brand-50 p-4">
          Đề đã mở cho học sinh nên không sửa nội dung/đáp án tại đây.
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
          <section className="min-w-0 space-y-3 rounded-2xl border border-line bg-surface p-4 xl:sticky xl:top-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-bold">Đối chiếu nguồn</h2>
              {data.sourceUrl && (
                <a
                  href={data.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-brand-700 underline"
                >
                  Tải file gốc
                </a>
              )}
              <select
                aria-label="Trang hoặc phần nguồn"
                value={pageNumber}
                onChange={(e) => setPageNumber(Number(e.target.value))}
                className="rounded-lg border border-line p-2"
              >
                {data.pages.map((p) => (
                  <option key={p.number} value={p.number}>
                    {p.method === "docx-native" ? "Phần Word" : "Trang"}{" "}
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
                Đã đối chiếu phần nguồn này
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
                        alt={`PDF gốc trang ${page.number}`}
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
                      Chữ trích xuất từ Word — không phải ảnh trang gốc. Tải
                      file gốc để đối chiếu bố cục.
                    </p>
                    <ExerciseText text={page.text} />
                  </div>
                )}
                <details className="text-sm">
                  <summary className="cursor-pointer font-semibold">
                    Chữ trích xuất & cảnh báo ({page.method})
                  </summary>
                  <ul className="my-3 list-disc space-y-1 pl-5 text-amber-800">
                    {page.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-muted p-3 font-sans">
                    {page.text || "Không nhận dạng được chữ; xem ảnh gốc."}
                  </pre>
                </details>
              </>
            )}
          </section>
          <section className="min-w-0 space-y-4 rounded-2xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-bold">Biên tập câu hỏi</h2>
              <Button
                icon={Plus}
                variant="secondary"
                disabled={readOnly || busy || draft.questions.length >= 200}
                onClick={add}
              >
                Thêm câu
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
                Chưa có câu hỏi được tách. Xem trang gốc và thêm từng câu. Đề có
                hình vẫn được giữ nguyên trong bản gốc, không bị bỏ mất.
              </p>
            ) : (
              <fieldset
                disabled={busy || readOnly}
                className="grid min-w-0 gap-4"
              >
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Loại câu">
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
                                  { id: "true", text: "Đúng" },
                                  { id: "false", text: "Sai" },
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
                  <Field label="Điểm">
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
                  <Field label="Trang nguồn">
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
                <Field label="Câu hỏi">
                  <textarea
                    className={control}
                    rows={3}
                    maxLength={10000}
                    value={question.prompt}
                    onChange={(e) => update({ prompt: e.target.value })}
                  />
                </Field>
                <Field label="Đoạn đọc / ngữ liệu / hướng dẫn chung">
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
                      aria-label={`Đáp án đúng: lựa chọn ${index + 1}`}
                      type="radio"
                      name="correct-option"
                      checked={question.acceptedAnswers[0] === option.id}
                      onChange={() => update({ acceptedAnswers: [option.id] })}
                    />
                    <textarea
                      aria-label={`Nội dung lựa chọn ${index + 1}`}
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
                        Xóa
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
                      Thêm lựa chọn
                    </Button>
                  )}
                {question.kind === "ShortAnswer" && (
                  <Field
                    label="Đáp án được chấp nhận — mỗi dòng một đáp án"
                    hint="Phân biệt hoa/thường và dấu câu; thêm biến thể được chấp nhận tại đây."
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
                    Giáo viên chấm tự luận; hệ thống không tự quyết định điểm.
                  </p>
                )}
                {question.image && (
                  <div className="rounded-lg bg-brand-50 p-3 text-sm">
                    Đã chọn hình/ngữ liệu từ trang {question.image.page}. Kiểm
                    tra không cắt mất nội dung hoặc lộ đáp án.
                    <Button
                      variant="ghost"
                      onClick={() => update({ image: null })}
                    >
                      Bỏ hình
                    </Button>
                  </div>
                )}
                {question.sourceAnswerEvidence && (
                  <p
                    className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm"
                    role="note"
                  >
                    <strong>Dấu hiệu đáp án từ file:</strong>{" "}
                    {question.sourceAnswerEvidence}
                    <br />
                    Đây là kết quả nhận diện từ nguồn, không phải xác nhận đề
                    gốc đúng. Đối chiếu lựa chọn hiện tại trước khi duyệt.
                  </p>
                )}
                <Field label="Giải thích đáp án (chỉ giáo viên)">
                  <textarea
                    className={control}
                    rows={2}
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
                  Tôi đã đối chiếu câu này: đủ chữ/ngữ liệu/hình, đúng lựa chọn
                  và đáp án, không lộ đáp án trong nội dung học sinh.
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
                  Xóa câu đang chọn
                </Button>
              </fieldset>
            )}
            <Field
              label="Phạm vi đề và nội dung loại trừ"
              hint="Ghi rõ bài/trang được giao; giải thích trang đáp án hoặc nội dung không đưa vào đề."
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
