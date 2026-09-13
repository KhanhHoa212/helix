import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenCheck,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
  Filter,
  History,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  SquareX,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button, Input } from "@/components/ui";
import { mentorLearningApi } from "@/features/mentor/learning/api/learningApi";
import type {
  AssignmentDto,
  AssignmentInput,
  SubmissionDto,
} from "@/features/mentor/learning/types";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";

const emptyAssignment: AssignmentInput = {
  classId: 0,
  title: "",
  instructions: "",
  skillAreaId: 0,
  deadline: "",
  maxScore: 100,
  allowLateSubmission: false,
  latePenaltyPercent: 0,
  allowResubmission: false,
  maxResubmissionCount: 0,
  maxSubmissionFiles: 1,
};
const statusName = ["Bản nháp", "Đã giao", "Quá hạn", "Đã đóng"];
const toLocalDateTime = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

export default function MentorAssignmentsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [submissionPage, setSubmissionPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [form, setForm] = useState<AssignmentInput>(emptyAssignment);
  const [editing, setEditing] = useState<AssignmentDto | null>(null);
  const [selected, setSelected] = useState<AssignmentDto | null>(null);
  const [grading, setGrading] = useState<SubmissionDto | null>(null);
  const [score, setScore] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);
  const [reopening, setReopening] = useState<AssignmentDto | null>(null);
  const [reopenDeadline, setReopenDeadline] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [gradeError, setGradeError] = useState<string | null>(null);
  const [attachmentInputKey, setAttachmentInputKey] = useState(0);
  const listParams = {
    pageNumber: page,
    pageSize: 8,
    status:
      statusFilter === ""
        ? undefined
        : (Number(statusFilter) as AssignmentDto["status"]),
  };
  const assignments = useQuery({
    queryKey: ["mentor-assignments", listParams],
    queryFn: () => mentorLearningApi.assignments(listParams),
  });
  const options = useQuery({
    queryKey: ["assignment-options"],
    queryFn: mentorLearningApi.assignmentOptions,
  });
  const submissions = useQuery({
    queryKey: ["assignment-submissions", selected?.id, submissionPage],
    queryFn: () => mentorLearningApi.submissions(selected!.id, submissionPage),
    enabled: Boolean(selected),
  });
  const attachments = useQuery({
    queryKey: ["assignment-attachments", selected?.id],
    queryFn: () => mentorLearningApi.assignmentAttachments(selected!.id),
    enabled: Boolean(selected),
  });
  const gradeHistory = useQuery({
    queryKey: ["grade-history", grading?.id],
    queryFn: () => mentorLearningApi.gradeHistory(grading!.id),
    enabled: Boolean(grading?.currentGrade),
  });
  const refreshAssignments = () =>
    void queryClient.invalidateQueries({ queryKey: ["mentor-assignments"] });
  const refreshSubmissions = () =>
    void queryClient.invalidateQueries({
      queryKey: ["assignment-submissions", selected?.id],
    });
  const save = useMutation({
    mutationFn: (input: AssignmentInput) =>
      editing
        ? mentorLearningApi.updateAssignment(editing, input)
        : mentorLearningApi.createAssignment(input),
    onSuccess: (assignment) => {
      toast.success(editing ? "Đã cập nhật bản nháp" : "Đã tạo bản nháp");
      setEditing(null);
      setForm(emptyAssignment);
      setSelected(assignment);
      setIsFormOpen(false);
      setPage(1);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể lưu bài tập.")),
  });
  const publish = useMutation({
    mutationFn: mentorLearningApi.publish,
    onSuccess: (updated) => {
      toast.success("Đã giao bài cho học sinh");
      setSelected(updated);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể giao bài.")),
  });
  const close = useMutation({
    mutationFn: mentorLearningApi.close,
    onSuccess: (updated) => {
      toast.success("Đã đóng bài tập");
      setSelected(updated);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể đóng bài tập.")),
  });
  const reopen = useMutation({
    mutationFn: () =>
      mentorLearningApi.reopen(
        reopening!,
        new Date(reopenDeadline).toISOString(),
      ),
    onSuccess: (updated) => {
      toast.success("Đã mở lại bài tập");
      setSelected(updated);
      setReopening(null);
      setReopenDeadline("");
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể mở lại bài tập.")),
  });
  const grade = useMutation({
    mutationFn: () =>
      mentorLearningApi.grade(
        grading!,
        score,
        feedback,
        changeReason || undefined,
      ),
    onSuccess: () => {
      toast.success("Đã lưu điểm và nhận xét");
      setGrading(null);
      setFeedback("");
      setChangeReason("");
      setGradeError(null);
      refreshSubmissions();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể chấm điểm.")),
  });
  const returnGrade = useMutation({
    mutationFn: mentorLearningApi.returnGrade,
    onSuccess: () => {
      toast.success("Học sinh đã có thể xem kết quả");
      refreshSubmissions();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể trả kết quả.")),
  });
  const uploadAttachment = useMutation({
    mutationFn: () =>
      mentorLearningApi.addAssignmentAttachment(selected!.id, attachment!),
    onSuccess: () => {
      toast.success("Đã đính kèm file");
      setAttachment(null);
      setAttachmentInputKey((value) => value + 1);
      void queryClient.invalidateQueries({
        queryKey: ["assignment-attachments", selected?.id],
      });
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể đính kèm file.")),
  });

  const beginEdit = (assignment: AssignmentDto) => {
    setEditing(assignment);
    setIsFormOpen(true);
    setForm({
      classId: assignment.classId,
      title: assignment.title,
      instructions: assignment.instructions ?? "",
      skillAreaId: assignment.skillAreaId,
      deadline: toLocalDateTime(assignment.deadline),
      maxScore: assignment.maxScore,
      allowLateSubmission: false,
      latePenaltyPercent: 0,
      allowResubmission: assignment.allowResubmission,
      maxResubmissionCount: assignment.maxResubmissionCount,
      maxSubmissionFiles: assignment.maxSubmissionFiles,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const chooseAssignment = (assignment: AssignmentDto) => {
    setSelected(assignment);
    setSubmissionPage(1);
    setGrading(null);
    setTimeout(
      () =>
        document
          .getElementById("mentor-assignment-workspace")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    if (!form.classId) return setFormError("Vui lòng chọn lớp được phân công.");
    if (!form.skillAreaId) return setFormError("Vui lòng chọn kỹ năng.");
    if (!form.title.trim())
      return setFormError("Vui lòng nhập tiêu đề bài tập.");
    const deadline = new Date(form.deadline);
    if (!form.deadline || Number.isNaN(deadline.getTime()))
      return setFormError("Vui lòng chọn hạn nộp hợp lệ.");
    if (!editing && deadline <= new Date())
      return setFormError("Hạn nộp phải ở trong tương lai.");
    if (form.maxScore <= 0) return setFormError("Điểm tối đa phải lớn hơn 0.");
    if (form.maxSubmissionFiles < 1)
      return setFormError("Bài tập phải cho phép ít nhất 1 file.");
    if (
      form.allowResubmission &&
      (form.maxResubmissionCount < 1 || form.maxResubmissionCount > 2)
    )
      return setFormError("Số lần thay bài phải từ 1 đến 2.");
    save.mutate({ ...form, deadline: new Date(form.deadline).toISOString() });
  };

  const submitGrade = (event: FormEvent) => {
    event.preventDefault();
    setGradeError(null);
    if (!grading || !selected) return;
    if (score < 0 || score > selected.maxScore)
      return setGradeError(`Điểm phải từ 0 đến ${selected.maxScore}.`);
    if (!feedback.trim())
      return setGradeError("Vui lòng nhập nhận xét cho học sinh.");
    if (grading.currentGrade && !changeReason.trim())
      return setGradeError("Vui lòng nhập lý do sửa điểm.");
    grade.mutate();
  };

  const submitReopen = () => {
    const deadline = new Date(reopenDeadline);
    if (
      !reopenDeadline ||
      Number.isNaN(deadline.getTime()) ||
      deadline <= new Date()
    ) {
      toast.error("Deadline mới phải là một thời điểm trong tương lai.");
      return;
    }
    reopen.mutate();
  };

  const openAccessUrl = async (
    loader: () => Promise<{ url: string }>,
    fallback: string,
  ) => {
    const tab = window.open("", "_blank");
    try {
      const { url } = await loader();
      if (tab) {
        tab.opener = null;
        tab.location.href = url;
      } else {
        window.location.assign(url);
      }
    } catch (error) {
      tab?.close();
      toast.error(getApiErrorMessage(error, fallback));
    }
  };

  const assignmentResult = assignments.data;
  const totalPages = Math.max(assignmentResult?.totalPages ?? 1, 1);
  const pageItems = assignmentResult?.items ?? [];
  useEffect(() => {
    if (!assignments.isFetching && page > totalPages) setPage(totalPages);
  }, [assignments.isFetching, page, totalPages]);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-12">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-700 via-teal-700 to-cyan-800 p-5 text-white shadow-lg shadow-emerald-700/15 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-100">
              Mentor Assessment
            </p>
            <h1 className="mt-1 text-xl font-black sm:text-2xl">
              Bài tập, bài nộp & chấm điểm
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-emerald-50">
              Soạn bản nháp, giao bài, theo dõi bài nộp và trả phản hồi trong
              một luồng rõ ràng.
            </p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-white/40 bg-white/10 text-white hover:bg-white/20"
              onClick={() => void assignments.refetch()}
              leadingIcon={
                <RefreshCw
                  className={`h-4 w-4 ${assignments.isFetching ? "animate-spin" : ""}`}
                />
              }
            >
              Làm mới
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-white text-emerald-800 hover:bg-emerald-50"
              onClick={() => {
                setEditing(null);
                setForm(emptyAssignment);
                setIsFormOpen((value) => !value);
              }}
              leadingIcon={
                isFormOpen ? (
                  <X className="h-4 w-4" />
                ) : (
                  <Plus className="h-4 w-4" />
                )
              }
            >
              {isFormOpen && !editing ? "Thu gọn" : "Tạo bài tập"}
            </Button>
          </div>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          {
            label: "Tổng kết quả",
            value: assignmentResult?.totalCount ?? 0,
            icon: BookOpenCheck,
          },
          {
            label: "Trang hiện tại",
            value: pageItems.length,
            icon: FileCheck2,
          },
          {
            label: "Bản nháp · trang",
            value: pageItems.filter((item) => item.status === 0).length,
            icon: Pencil,
          },
          {
            label: "Đã giao · trang",
            value: pageItems.filter((item) => item.status === 1).length,
            icon: Send,
          },
        ].map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-3 rounded-xl border border-emerald-100 bg-white p-3 shadow-sm"
          >
            <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
              <Icon className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[11px] font-medium text-slate-500">{label}</p>
              <p className="text-lg font-black text-slate-900">
                {assignments.isLoading ? "—" : value}
              </p>
            </div>
          </div>
        ))}
      </div>

      {isFormOpen && (
        <form
          id="assignment-form"
          noValidate
          onSubmit={submit}
          className="grid gap-4 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-2"
        >
          <div className="flex items-center justify-between gap-3 md:col-span-2">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                Biểu mẫu bài tập
              </p>
              <h2 className="font-black text-slate-900">
                {editing ? `Sửa bản nháp: ${editing.title}` : "Tạo bài tập mới"}
              </h2>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setEditing(null);
                setForm(emptyAssignment);
                setIsFormOpen(false);
              }}
              aria-label="Đóng biểu mẫu"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <label className="space-y-1 text-sm font-medium">
            Lớp
            <select
              disabled={Boolean(editing)}
              value={form.classId || ""}
              onChange={(e) =>
                setForm({ ...form, classId: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="">Chọn lớp được phân công</option>
              {options.data?.classes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm font-medium">
            Kỹ năng
            <select
              value={form.skillAreaId || ""}
              onChange={(e) =>
                setForm({ ...form, skillAreaId: Number(e.target.value) })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
            >
              <option value="">Chọn kỹ năng</option>
              {options.data?.skillAreas.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <Input
            label="Tiêu đề"
            maxLength={255}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <Input
            label="Hạn nộp"
            type="datetime-local"
            value={form.deadline}
            onChange={(e) => setForm({ ...form, deadline: e.target.value })}
          />
          <label className="space-y-1 text-sm font-medium md:col-span-2">
            Hướng dẫn
            <textarea
              rows={4}
              value={form.instructions}
              onChange={(e) =>
                setForm({ ...form, instructions: e.target.value })
              }
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2"
              placeholder="Nêu rõ yêu cầu và tiêu chí hoàn thành"
            />
          </label>
          <Input
            label="Điểm tối đa"
            type="number"
            min={0.01}
            step="0.01"
            value={form.maxScore}
            onChange={(e) =>
              setForm({ ...form, maxScore: Number(e.target.value) })
            }
          />
          <Input
            label="Số file tối đa"
            type="number"
            min={1}
            value={form.maxSubmissionFiles}
            onChange={(e) =>
              setForm({ ...form, maxSubmissionFiles: Number(e.target.value) })
            }
          />
          <label className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={form.allowResubmission}
              onChange={(e) =>
                setForm({
                  ...form,
                  allowResubmission: e.target.checked,
                  maxResubmissionCount: e.target.checked
                    ? Math.max(1, form.maxResubmissionCount)
                    : 0,
                })
              }
            />{" "}
            Cho phép thay bài trước hạn
          </label>
          <Input
            label="Số lần được thay (tối đa 2)"
            type="number"
            min={0}
            max={2}
            disabled={!form.allowResubmission}
            value={form.maxResubmissionCount}
            onChange={(e) =>
              setForm({ ...form, maxResubmissionCount: Number(e.target.value) })
            }
          />
          {options.isError && (
            <p className="text-sm text-red-600 md:col-span-2">
              Không tải được danh sách lớp và kỹ năng.
            </p>
          )}
          {!options.isLoading &&
            !options.isError &&
            options.data?.classes.length === 0 && (
              <p className="text-sm text-amber-700 md:col-span-2">
                Bạn chưa được phân công lớp đang hoạt động.
              </p>
            )}
          {!options.isLoading &&
            !options.isError &&
            options.data?.skillAreas.length === 0 && (
              <p className="text-sm text-amber-700 md:col-span-2">
                Hệ thống chưa có kỹ năng để tạo bài tập.
              </p>
            )}
          {formError && (
            <p
              role="alert"
              className="text-sm font-medium text-red-600 md:col-span-2"
            >
              {formError}
            </p>
          )}
          <Button
            type="submit"
            className="bg-emerald-600 hover:bg-emerald-700"
            disabled={
              options.isLoading ||
              options.isError ||
              !options.data?.classes.length ||
              !options.data?.skillAreas.length
            }
            isLoading={save.isPending}
            leadingIcon={<BookOpenCheck className="h-4 w-4" />}
          >
            {editing ? "Lưu thay đổi" : "Tạo bản nháp"}
          </Button>
        </form>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-black text-slate-900">Danh sách bài tập</h2>
            <p className="text-xs text-slate-500">
              Chọn một bài để quản lý file, bài nộp và chấm điểm.
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
            <Filter className="h-4 w-4 text-emerald-600" />
            <span className="sr-only">Lọc trạng thái</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="0">Bản nháp</option>
              <option value="1">Đã giao</option>
              <option value="2">Quá hạn</option>
              <option value="3">Đã đóng</option>
            </select>
          </label>
        </div>
        <div className="p-4">
          {assignments.isLoading && (
            <div className="grid gap-3 sm:grid-cols-2">
              {[1, 2, 3, 4].map((item) => (
                <div
                  key={item}
                  className="h-32 animate-pulse rounded-xl bg-slate-100"
                />
              ))}
            </div>
          )}
          {assignments.isError && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
            >
              Không tải được bài tập.{" "}
              <button
                className="font-bold underline"
                onClick={() => void assignments.refetch()}
              >
                Thử lại
              </button>
            </p>
          )}
          {!assignments.isLoading &&
            !assignments.isError &&
            pageItems.length === 0 && (
              <p className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500">
                Không có bài tập phù hợp.
              </p>
            )}
          <div className="grid gap-3 lg:grid-cols-2">
            {pageItems.map((assignment) => (
              <article
                key={assignment.id}
                className={`rounded-xl border p-4 transition ${selected?.id === assignment.id ? "border-emerald-400 bg-emerald-50/60 ring-2 ring-emerald-500/10" : "border-slate-200 hover:border-emerald-300"}`}
              >
                <button
                  type="button"
                  className="w-full text-left"
                  onClick={() => chooseAssignment(assignment)}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-black text-slate-900">
                        {assignment.title}
                      </p>
                      <p className="mt-1 text-xs font-medium text-emerald-700">
                        {assignment.className} · {assignment.skillAreaName}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                      {assignment.isPastDue && assignment.status !== 3
                        ? "Đã hết hạn"
                        : statusName[assignment.status]}
                    </span>
                  </div>
                  <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
                    <CalendarClock className="h-4 w-4" />
                    Hạn {new Date(assignment.deadline).toLocaleString("vi-VN")}
                  </p>
                </button>
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {assignment.status === 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => beginEdit(assignment)}
                      leadingIcon={<Pencil className="h-4 w-4" />}
                    >
                      Sửa
                    </Button>
                  )}
                  {assignment.status === 0 && (
                    <Button
                      size="sm"
                      className="bg-emerald-600 hover:bg-emerald-700"
                      isLoading={
                        publish.isPending &&
                        publish.variables?.id === assignment.id
                      }
                      onClick={() =>
                        window.confirm(
                          "Giao bài này cho học sinh? Sau khi giao, bản nháp sẽ không còn chỉnh sửa được.",
                        ) && publish.mutate(assignment)
                      }
                      leadingIcon={<Send className="h-4 w-4" />}
                    >
                      Giao bài
                    </Button>
                  )}
                  {(assignment.status === 1 || assignment.status === 2) && (
                    <Button
                      size="sm"
                      variant="danger"
                      isLoading={
                        close.isPending && close.variables?.id === assignment.id
                      }
                      onClick={() =>
                        window.confirm(
                          "Đóng bài tập này và ngừng nhận bài nộp?",
                        ) && close.mutate(assignment)
                      }
                      leadingIcon={<SquareX className="h-4 w-4" />}
                    >
                      Đóng
                    </Button>
                  )}
                  {(assignment.isPastDue || assignment.status === 3) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setReopening(assignment)}
                    >
                      Mở lại
                    </Button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
        {!assignments.isLoading &&
          !assignments.isError &&
          (assignmentResult?.totalCount ?? 0) > 0 && (
            <nav
              aria-label="Phân trang bài tập"
              className="flex items-center justify-between border-t border-slate-100 px-4 py-3"
            >
              <p className="text-xs text-slate-500">
                Trang <b>{assignmentResult?.pageNumber}</b>/{totalPages} ·{" "}
                {assignmentResult?.totalCount} bài
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !assignmentResult?.hasPreviousPage || assignments.isFetching
                  }
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                  aria-label="Trang trước"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !assignmentResult?.hasNextPage || assignments.isFetching
                  }
                  onClick={() => setPage((value) => value + 1)}
                  aria-label="Trang sau"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </nav>
          )}
      </section>

      {reopening && (
        <section className="flex flex-col gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5 shadow-sm sm:flex-row sm:items-end">
          <div className="flex-1">
            <h2 className="font-black">Mở lại · {reopening.title}</h2>
            <p className="mb-3 text-xs text-slate-600">
              Chọn deadline mới trong tương lai; học sinh sẽ được nộp lại đến
              đúng thời điểm này.
            </p>
            <Input
              label="Deadline mới"
              type="datetime-local"
              required
              value={reopenDeadline}
              onChange={(e) => setReopenDeadline(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              disabled={!reopenDeadline}
              isLoading={reopen.isPending}
              onClick={submitReopen}
            >
              Xác nhận mở lại
            </Button>
            <Button variant="ghost" onClick={() => setReopening(null)}>
              Hủy
            </Button>
          </div>
        </section>
      )}

      {selected && (
        <section
          id="mentor-assignment-workspace"
          className="scroll-mt-24 flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-teal-50 p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              Bài tập đang mở
            </p>
            <h2 className="font-black text-slate-900">{selected.title}</h2>
            <p className="text-xs text-slate-600">
              {selected.className} · {selected.skillAreaName} · Tối đa{" "}
              {selected.maxScore} điểm
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelected(null);
              setGrading(null);
            }}
            className="self-start rounded-lg p-2 text-slate-500 hover:bg-white"
            aria-label="Đóng bài tập đang mở"
          >
            <X className="h-4 w-4" />
          </button>
        </section>
      )}

      {selected && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-emerald-600" />
            <h2 className="font-black text-slate-900">Tài liệu đính kèm</h2>
          </div>
          {selected.status === 0 && (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <p className="mb-3 text-xs text-slate-500">
                  Thêm file khi bài còn là bản nháp.
                </p>
                <Input
                  key={attachmentInputKey}
                  label="Chọn file"
                  type="file"
                  accept=".pdf,.docx,.mp4"
                  onChange={(e) => setAttachment(e.target.files?.[0] ?? null)}
                />
              </div>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700"
                disabled={!attachment}
                isLoading={uploadAttachment.isPending}
                onClick={() => uploadAttachment.mutate()}
                leadingIcon={<Paperclip className="h-4 w-4" />}
              >
                Đính kèm
              </Button>
            </div>
          )}
          {attachments.isLoading && (
            <p className="text-sm text-slate-500">Đang tải file đính kèm…</p>
          )}
          {attachments.isError && (
            <p className="text-sm text-red-600">
              Không tải được file đính kèm.
            </p>
          )}
          {!attachments.isLoading &&
            !attachments.isError &&
            attachments.data?.length === 0 && (
              <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                Bài tập chưa có file đính kèm.
              </p>
            )}
          {attachments.data?.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3"
            >
              <span className="truncate text-sm font-medium">
                {item.fileName}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void openAccessUrl(
                    () =>
                      mentorLearningApi.assignmentAttachmentAccessUrl(
                        selected.id,
                        item.id,
                      ),
                    "Không thể mở file đính kèm.",
                  )
                }
                leadingIcon={<Download className="h-4 w-4" />}
              >
                Mở file
              </Button>
            </div>
          ))}
        </section>
      )}

      {selected && selected.status !== 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-600" />
            <h2 className="font-black text-slate-900">Bài nộp của học sinh</h2>
          </div>
          {submissions.isLoading && (
            <p className="text-sm text-slate-500">Đang tải…</p>
          )}
          {submissions.isError && (
            <p className="text-sm text-red-600">
              Không tải được danh sách bài nộp.
            </p>
          )}
          {!submissions.isLoading && submissions.data?.items.length === 0 && (
            <p className="text-sm text-slate-500">Chưa có bài nộp.</p>
          )}
          {submissions.data?.items.map((submission) => (
            <article
              key={submission.id}
              className="flex flex-col justify-between gap-3 border-b py-3 last:border-0 sm:flex-row sm:items-center"
            >
              <div className="min-w-0">
                <p className="font-semibold">
                  {submission.studentName} · lần {submission.attemptNumber}
                </p>
                <p className="text-xs text-slate-500">
                  {submission.textResponse || "Không có nội dung chữ"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {submission.files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() =>
                        void openAccessUrl(
                          () =>
                            mentorLearningApi.submissionFileAccessUrl(
                              submission.id,
                              file.id,
                            ),
                          "Không thể mở file bài nộp.",
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {file.fileName}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={new Date() < new Date(selected.deadline)}
                  onClick={() => {
                    setGrading(submission);
                    setScore(submission.currentGrade?.score ?? 0);
                    setFeedback(submission.currentGrade?.feedback ?? "");
                  }}
                >
                  Chấm / sửa điểm
                </Button>
                {submission.status === 3 && (
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700"
                    isLoading={
                      returnGrade.isPending &&
                      returnGrade.variables?.id === submission.id
                    }
                    onClick={() => returnGrade.mutate(submission)}
                  >
                    Trả kết quả
                  </Button>
                )}
              </div>
            </article>
          ))}
          {(submissions.data?.totalPages ?? 0) > 1 && (
            <nav
              aria-label="Phân trang bài nộp"
              className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"
            >
              <p className="text-xs text-slate-500">
                Trang {submissions.data?.pageNumber}/
                {submissions.data?.totalPages} · {submissions.data?.totalCount}{" "}
                bài nộp
              </p>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !submissions.data?.hasPreviousPage || submissions.isFetching
                  }
                  onClick={() =>
                    setSubmissionPage((value) => Math.max(1, value - 1))
                  }
                  aria-label="Trang bài nộp trước"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={
                    !submissions.data?.hasNextPage || submissions.isFetching
                  }
                  onClick={() => setSubmissionPage((value) => value + 1)}
                  aria-label="Trang bài nộp sau"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
              </div>
            </nav>
          )}
          {new Date() < new Date(selected.deadline) && (
            <p className="mt-3 text-sm text-amber-700">
              Chấm điểm sẽ mở sau deadline.
            </p>
          )}
        </section>
      )}

      {grading && (
        <form
          noValidate
          onSubmit={submitGrade}
          className="grid gap-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm sm:p-5 md:grid-cols-2"
        >
          <h2 className="md:col-span-2 font-black">
            Chấm bài · {grading.studentName}
          </h2>
          <Input
            label={`Điểm (tối đa ${selected?.maxScore})`}
            type="number"
            min={0}
            max={selected?.maxScore}
            step="0.01"
            value={score}
            onChange={(e) => setScore(Number(e.target.value))}
          />
          <Input
            label="Nhận xét bắt buộc"
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
          />
          {grading.currentGrade && (
            <Input
              label="Lý do sửa điểm"
              value={changeReason}
              onChange={(e) => setChangeReason(e.target.value)}
            />
          )}
          {gradeError && (
            <p
              role="alert"
              className="text-sm font-medium text-red-600 md:col-span-2"
            >
              {gradeError}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-700"
              isLoading={grade.isPending}
            >
              Lưu điểm
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setGrading(null)}
            >
              Hủy
            </Button>
          </div>
          {grading.currentGrade && (
            <div className="md:col-span-2">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold">
                <History className="h-4 w-4" />
                Lịch sử chấm
              </p>
              {gradeHistory.isLoading && (
                <p className="text-sm text-slate-500">Đang tải lịch sử…</p>
              )}
              {gradeHistory.isError && (
                <p className="text-sm text-red-600">
                  Không tải được lịch sử điểm.
                </p>
              )}
              {gradeHistory.data?.map((item) => (
                <div
                  key={item.id}
                  className="mb-2 rounded-xl border border-emerald-200 bg-white p-3 text-sm"
                >
                  <p className="font-semibold">
                    {item.score} điểm {item.isCurrent ? "· hiện hành" : ""}
                  </p>
                  <p className="text-slate-600">{item.feedback}</p>
                  {item.changeReason && (
                    <p className="mt-1 text-xs text-slate-500">
                      Lý do sửa: {item.changeReason}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
