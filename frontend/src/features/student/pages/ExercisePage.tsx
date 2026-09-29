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

export default function ExercisePage() {
  const { assignmentId } = useParams();
  const id = Number(assignmentId);
  const query = useQuery({
    queryKey: ["student-exercise", id],
    queryFn: ({ signal }) => exercisesApi.student(id, signal),
  });
  if (query.isPending) return <LoadingState label="Đang tải bài tập…" />;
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
        await query.refetch({ throwOnError: true });
      }}
    />
  );
}

function ExerciseForm({
  data,
  onSubmitted,
}: {
  data: StudentExercise;
  onSubmitted: () => Promise<void>;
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
  const [saveStatus, setSaveStatus] = useState("Bản nháp đã tải");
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
  const [now, setNow] = useState(() => Date.now());
  const request = useRef<{ fingerprint: string; key: string } | null>(null);
  const closed =
    !data.acceptingAnswers || now + serverOffset >= Date.parse(data.deadline);
  const answered = data.questions.filter((q) =>
    (values[q.id] ?? "").trim(),
  ).length;
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useCallback(async () => {
    if (
      saving.current ||
      submitting.current ||
      !data.acceptingAnswers ||
      Date.now() + serverOffset >= Date.parse(data.deadline)
    )
      return;
    saving.current = true;
    setSaveStatus("Đang lưu…");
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
        setSaveStatus("Đã lưu bản nháp trên hệ thống");
      } else setSaveStatus("Có thay đổi mới chưa lưu");
      setError("");
    } catch (failure) {
      autoSavePaused.current = true;
      setSaveStatus("Chưa lưu được");
      setError(
        `${normalizeApiError(failure).message} Câu trả lời vẫn còn trên màn hình; hãy thử lưu lại.`,
      );
    } finally {
      saving.current = false;
    }
  }, [data.assignmentId, data.acceptingAnswers, data.deadline, serverOffset]);
  useEffect(() => {
    if (!dirty || closed) return;
    const timer = window.setInterval(() => {
      if (!autoSavePaused.current) void save();
    }, 1800);
    return () => window.clearInterval(timer);
  }, [values, dirty, closed, save]);
  function change(id: string, value: string) {
    autoSavePaused.current = false;
    const next = { ...currentValues.current, [id]: value };
    currentValues.current = next;
    setValues(next);
    setDirty(true);
    setSaveStatus("Có thay đổi chưa lưu");
  }
  async function submit() {
    if (submitting.current || closed) return;
    if (pendingImages.length) {
      setError("Chưa tải đủ hình câu hỏi. Hãy tải lại hình trước khi nộp bài.");
      setConfirm(false);
      return;
    }
    if (saving.current) {
      setError("Đang lưu nháp, vui lòng đợi một chút rồi nộp lại.");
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
    try {
      await exercisesApi.submit(
        data.assignmentId,
        answers,
        request.current.key,
      );
      setDirty(false);
      await onSubmitted();
    } catch (failure) {
      setError(
        `${normalizeApiError(failure).message} Chưa xác nhận nộp thành công; câu trả lời vẫn được giữ lại.`,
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
        `${normalizeApiError(failure).message} Hãy tải lại trạng thái trước khi thử lại.`,
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <Link
        to="/student/assignments"
        className="inline-flex items-center gap-2 text-sm text-brand-700"
      >
        <ArrowLeft size={16} /> Bài tập của tôi
      </Link>
      <PageHeader
        title={data.title}
        description={`Hạn nộp: ${formatDateTime(data.deadline)}. Đúng giờ này hệ thống đóng nhận bài.`}
      />
      {data.submissionId && (
        <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-5">
          <CheckCircle2 className="text-green-700" />
          <div>
            <strong>Đã nộp bài</strong>
            <p className="text-sm">
              Trạng thái: {data.submissionStatus}. Điểm chính thức hiển thị khi
              giáo viên trả bài.
            </p>
            {data.canWithdraw &&
              now + serverOffset < Date.parse(data.deadline) && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setConfirmWithdraw(true)}
                >
                  Rút bài để sửa
                </Button>
              )}
          </div>
        </div>
      )}
      {closed && !data.submissionId && (
        <p role="alert" className="rounded-xl bg-amber-50 p-4">
          Bài tập hiện không nhận bài. Chỉ giáo viên có thể mở lại thời hạn.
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
              void onSubmitted().catch((failure: unknown) =>
                setError(normalizeApiError(failure).message),
              )
            }
          >
            Tải lại trạng thái
          </button>
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
        <main className="min-w-0 space-y-5">
          {data.instructions && (
            <section className="whitespace-pre-wrap rounded-2xl border border-line bg-surface p-5 leading-7">
              <h2 className="mb-2 font-bold">Hướng dẫn làm bài</h2>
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
        <aside className="space-y-4 rounded-2xl border border-line bg-surface p-5 lg:sticky lg:top-4">
          {pendingImages.length > 0 && (
            <div
              role="alert"
              className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm"
            >
              <p>
                Còn {pendingImages.length} hình chưa tải được. Bạn vẫn có thể
                lưu nháp, nhưng cần xem đủ hình trước khi nộp.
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
                Tải lại hình
              </Button>
            </div>
          )}
          <h2 className="font-bold">Tiến độ làm bài</h2>
          <p className="text-sm">
            Đã trả lời {answered}/{data.questions.length} câu
          </p>
          <progress
            aria-label="Tiến độ trả lời"
            max={data.questions.length}
            value={answered}
            className="h-2 w-full accent-brand-700"
          />
          <div className="grid grid-cols-5 gap-2">
            {data.questions.map((q, index) => (
              <a
                key={q.id}
                aria-label={`Đến câu ${index + 1}${values[q.id]?.trim() ? ", đã trả lời" : ", chưa trả lời"}`}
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
                {saveStatus}. Lưu nháp không phải nộp bài.
              </p>
              <Button
                variant="secondary"
                icon={Save}
                disabled={closed || busy}
                onClick={() => void save()}
              >
                Lưu nháp
              </Button>
              <Button
                icon={Send}
                disabled={closed || busy || pendingImages.length > 0}
                onClick={() => setConfirm(true)}
              >
                {busy ? "Đang nộp…" : "Nộp bài"}
              </Button>
            </>
          )}
          <p className="text-xs leading-5 text-ink-muted">
            Kiểm tra câu chưa trả lời trước khi nộp. Không tự động nộp khi hết
            giờ.
          </p>
        </aside>
      </div>
      <ConfirmDialog
        open={confirmWithdraw}
        title="Rút bài để sửa và nộp lại?"
        description="Câu trả lời vừa nộp sẽ được giữ trong bản nháp. Bài này không còn được tính là đã nộp và điểm gợi ý cũ sẽ bị xóa. Bạn phải nộp lại trước hạn; lần nộp mới được tính vào số lượt giáo viên cho phép."
        confirmLabel="Rút bài để sửa"
        onConfirm={() => void withdraw()}
        onCancel={() => setConfirmWithdraw(false)}
      />
      <ConfirmDialog
        open={confirm}
        title="Xác nhận nộp bài?"
        description={`Bạn đã trả lời ${answered}/${data.questions.length} câu. Còn ${data.questions.length - answered} câu chưa trả lời. Sau khi nộp, bạn không sửa trực tiếp bài này.`}
        confirmLabel="Xác nhận nộp"
        onConfirm={() => void submit()}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
