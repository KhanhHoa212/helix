import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Filter,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button, ConfirmDialog } from "@/components/ui";
import { mentorLearningApi } from "@/features/mentor/learning/api/learningApi";
import {
  MentorAssignmentFormModal,
  MentorAssignmentListCard,
  MentorAssignmentStatsStrip,
  MentorAssignmentWorkspace,
  MentorGradingDialog,
  MentorReopenDialog,
} from "@/features/mentor/learning/components";
import type {
  AssignmentDto,
  AssignmentInput,
  AssignmentStatus,
  SubmissionDto,
} from "@/features/mentor/learning/types";
import { getApiErrorMessage } from "@/shared/api/getApiErrorMessage";

const PAGE_SIZE = 7;

export default function MentorAssignmentsPage() {
  const queryClient = useQueryClient();

  // Master list state
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState("");
  const [classFilter, setClassFilter] = useState<number>(0);
  const [selected, setSelected] = useState<AssignmentDto | null>(null);

  // Workspace detail state
  const [submissionPage, setSubmissionPage] = useState(1);

  // Modals state
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<AssignmentDto | null>(null);
  const [gradingSubmission, setGradingSubmission] = useState<SubmissionDto | null>(null);
  const [reopeningAssignment, setReopeningAssignment] = useState<AssignmentDto | null>(null);
  const [confirmation, setConfirmation] = useState<{
    action: "publish" | "close";
    assignment: AssignmentDto;
  } | null>(null);

  // Server params
  const listParams = {
    pageNumber: page,
    pageSize: PAGE_SIZE,
    status:
      statusFilter === ""
        ? undefined
        : (statusFilter as AssignmentStatus),
    classId: classFilter || undefined,
  };

  // Queries
  const assignments = useQuery({
    queryKey: ["mentor-assignments", listParams],
    queryFn: () => mentorLearningApi.assignments(listParams),
  });

  const options = useQuery({
    queryKey: ["assignment-options"],
    queryFn: mentorLearningApi.assignmentOptions,
    staleTime: 60_000,
  });

  const attachments = useQuery({
    queryKey: ["assignment-attachments", selected?.id],
    queryFn: () => mentorLearningApi.assignmentAttachments(selected!.id),
    enabled: Boolean(selected),
  });

  const submissions = useQuery({
    queryKey: ["assignment-submissions", selected?.id, submissionPage],
    queryFn: () => mentorLearningApi.submissions(selected!.id, submissionPage),
    enabled: Boolean(selected),
  });

  const gradeHistory = useQuery({
    queryKey: ["grade-history", gradingSubmission?.id],
    queryFn: () => mentorLearningApi.gradeHistory(gradingSubmission!.id),
    enabled: Boolean(gradingSubmission?.currentGrade),
  });

  // Keep the workspace aligned with the current server-filtered page.
  useEffect(() => {
    const items = assignments.data?.items ?? [];
    if (items.length === 0) {
      if (selected) setSelected(null);
      return;
    }

    const matching = selected
      ? items.find((assignment) => assignment.id === selected.id)
      : undefined;
    if (!matching || matching.updatedAt !== selected?.updatedAt) {
      setSelected(matching ?? items[0]);
    }
  }, [assignments.data?.items]);

  const refreshAssignments = () =>
    void queryClient.invalidateQueries({ queryKey: ["mentor-assignments"] });

  const refreshSubmissions = () =>
    void queryClient.invalidateQueries({
      queryKey: ["assignment-submissions", selected?.id],
    });

  const refreshAttachments = () =>
    void queryClient.invalidateQueries({
      queryKey: ["assignment-attachments", selected?.id],
    });

  // Mutations
  const saveMutation = useMutation({
    mutationFn: async ({
      input,
      initialFile,
    }: {
      input: AssignmentInput;
      initialFile?: File | null;
    }) => {
      if (editingAssignment) {
        return await mentorLearningApi.updateAssignment(editingAssignment, input);
      }
      // Create new assignment
      const created = await mentorLearningApi.createAssignment(input);

      // If mentor selected an initial prompt file, automatically attach it!
      if (initialFile) {
        try {
          await mentorLearningApi.addAssignmentAttachment(created.id, initialFile);
        } catch (uploadErr) {
          toast.error(
            `Bài tập đã được tạo nhưng tải file thất bại: ${getApiErrorMessage(uploadErr, "Lỗi tải file")}`,
          );
        }
      }
      return created;
    },
    onSuccess: (savedAssignment) => {
      toast.success(
        editingAssignment
          ? "Đã cập nhật bài tập"
          : "Đã tạo bản nháp bài tập thành công",
      );
      setEditingAssignment(null);
      setIsFormOpen(false);
      setSelected(savedAssignment);
      setPage(1);
      refreshAssignments();
      refreshAttachments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể lưu bài tập.")),
  });

  const publishMutation = useMutation({
    mutationFn: mentorLearningApi.publish,
    onSuccess: (updated) => {
      toast.success("Đã đăng bài tập cho học sinh");
      setSelected(updated);
      setConfirmation(null);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể đăng bài tập.")),
  });

  const closeMutation = useMutation({
    mutationFn: mentorLearningApi.close,
    onSuccess: (updated) => {
      toast.success("Đã đóng bài tập");
      setSelected(updated);
      setConfirmation(null);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể đóng bài tập.")),
  });

  const reopenMutation = useMutation({
    mutationFn: (newDeadline: string) =>
      mentorLearningApi.reopen(reopeningAssignment!, newDeadline),
    onSuccess: (updated) => {
      toast.success("Đã gia hạn và mở lại bài tập thành công");
      setSelected(updated);
      setReopeningAssignment(null);
      refreshAssignments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể mở lại bài tập.")),
  });

  const addAttachmentMutation = useMutation({
    mutationFn: (file: File) =>
      mentorLearningApi.addAssignmentAttachment(selected!.id, file),
    onSuccess: () => {
      toast.success("Đã đính kèm file đề bài thành công");
      refreshAttachments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể đính kèm file.")),
  });

  const deleteAttachmentMutation = useMutation({
    mutationFn: (attachmentId: number) =>
      mentorLearningApi.deleteAssignmentAttachment(selected!.id, attachmentId),
    onSuccess: () => {
      toast.success("Đã xóa file đính kèm");
      refreshAttachments();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể xóa file đính kèm.")),
  });

  const gradeMutation = useMutation({
    mutationFn: ({
      score,
      feedback,
      changeReason,
    }: {
      score: number;
      feedback: string;
      changeReason?: string;
    }) =>
      mentorLearningApi.grade(
        gradingSubmission!,
        score,
        feedback,
        changeReason || undefined,
      ),
    onSuccess: () => {
      toast.success("Đã lưu điểm và nhận xét thành công");
      setGradingSubmission(null);
      refreshSubmissions();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể lưu điểm.")),
  });

  const returnGradeMutation = useMutation({
    mutationFn: mentorLearningApi.returnGrade,
    onSuccess: () => {
      toast.success("Đã trả kết quả cho học sinh xem");
      refreshSubmissions();
    },
    onError: (error) =>
      toast.error(getApiErrorMessage(error, "Không thể trả kết quả.")),
  });

  // Access URL helper (for viewing files in browser)
  const openAccessUrl = async (
    loader: () => Promise<{ url: string }>,
    fallbackMessage: string,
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
      toast.error(getApiErrorMessage(error, fallbackMessage));
    }
  };

  const handleOpenAttachment = (attachmentId: number) => {
    if (!selected) return;
    void openAccessUrl(
      () =>
        mentorLearningApi.assignmentAttachmentAccessUrl(
          selected.id,
          attachmentId,
        ),
      "Không thể mở tài liệu đính kèm.",
    );
  };

  const handleOpenSubmissionFile = (
    submissionId: number,
    fileId: number,
  ) => {
    void openAccessUrl(
      () =>
        mentorLearningApi.submissionFileAccessUrl(submissionId, fileId),
      "Không thể mở file bài nộp của học sinh.",
    );
  };

  const rawItems = assignments.data?.items ?? [];
  const filteredItems = rawItems;
  const totalPages = Math.max(assignments.data?.totalPages ?? 1, 1);

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 pb-12">
      {/* 1. Page Header */}
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-800 via-teal-800 to-cyan-900 p-5 text-white shadow-lg shadow-emerald-900/10 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-300">
                Mentor Portal
              </span>
              <span className="text-emerald-400/60">/</span>
              <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-100">
                Học tập & Bài tập
              </span>
            </div>
            <h1 className="mt-1 text-xl font-black tracking-tight sm:text-2xl">
              Quản lý Bài tập & Chấm điểm
            </h1>
            <p className="mt-1 max-w-2xl text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
              Soạn bài tập, đính kèm đề bài, theo dõi bài nộp và trả phản hồi cho học sinh trong một luồng làm việc liền mạch.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-white/30 bg-white/10 text-white hover:bg-white/20 h-9 px-3 text-xs"
              onClick={() => void assignments.refetch()}
              leadingIcon={
                <RefreshCw
                  className={`h-3.5 w-3.5 ${assignments.isFetching ? "animate-spin" : ""}`}
                />
              }
            >
              Làm mới
            </Button>

            <Button
              type="button"
              size="sm"
              className="bg-white text-emerald-900 hover:bg-emerald-50 h-9 px-3.5 text-xs font-bold shadow-xs"
              onClick={() => {
                setEditingAssignment(null);
                setIsFormOpen(true);
              }}
              leadingIcon={<Plus className="h-4 w-4" />}
            >
              Tạo bài tập mới
            </Button>
          </div>
        </div>
      </header>

      {/* 2. Stats Strip */}
      <MentorAssignmentStatsStrip
        totalCount={assignments.data?.totalCount ?? 0}
        items={rawItems}
        isLoading={assignments.isLoading}
      />

      {/* 3. Master-Detail Grid */}
      <div className="grid grid-cols-12 gap-4 lg:items-start">
        {/* LEFT COLUMN: Master List & Filters (5 cols on lg, 4 on xl) */}
        <section className="col-span-12 lg:col-span-5 xl:col-span-4 space-y-3">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Filter className="h-3.5 w-3.5 text-emerald-600" />
                <span>Bộ lọc bài tập</span>
              </div>
              <span className="text-[11px] font-semibold text-slate-400">
                {filteredItems.length} bài
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* Status filter */}
              <select
                aria-label="Lọc trạng thái"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-8.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="Draft">Bản nháp</option>
                <option value="Published">Đã đăng</option>
                <option value="PastDue">Quá hạn</option>
                <option value="Closed">Đã đóng</option>
              </select>

              {/* Class filter */}
              <select
                aria-label="Lọc theo lớp"
                value={classFilter}
                onChange={(e) => setClassFilter(Number(e.target.value))}
                className="h-8.5 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15"
              >
                <option value={0}>Tất cả lớp học</option>
                {(options.data?.classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Assignments List */}
          <div className="space-y-2">
            {assignments.isLoading && (
              <div className="space-y-2">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-24 animate-pulse rounded-xl bg-slate-100 border border-slate-200"
                  />
                ))}
              </div>
            )}

            {assignments.isError && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-center">
                <p className="text-xs font-semibold text-red-700">
                  Không tải được danh sách bài tập.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-2 text-xs"
                  onClick={() => void assignments.refetch()}
                >
                  Thử lại
                </Button>
              </div>
            )}

            {!assignments.isLoading && filteredItems.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 bg-white p-6 text-center shadow-2xs">
                <p className="text-xs text-slate-500 font-medium">
                  Không tìm thấy bài tập phù hợp.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 text-xs"
                  onClick={() => {
                    setStatusFilter("");
                    setClassFilter(0);
                    setPage(1);
                  }}
                >
                  Xóa bộ lọc
                </Button>
              </div>
            )}

            {filteredItems.map((assignment) => (
              <MentorAssignmentListCard
                key={assignment.id}
                assignment={assignment}
                isSelected={selected?.id === assignment.id}
                onSelect={(chosen) => {
                  setSelected(chosen);
                  setSubmissionPage(1);
                }}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-2 px-3 text-xs shadow-2xs">
              <span className="text-slate-500 font-medium">
                Trang {page} / {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 w-7 p-0"
                  disabled={page <= 1 || assignments.isFetching}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 w-7 p-0"
                  disabled={page >= totalPages || assignments.isFetching}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
        </section>

        {/* RIGHT COLUMN: Assignment Detail Workspace (7 cols on lg, 8 on xl) */}
        <section className="col-span-12 lg:col-span-7 xl:col-span-8">
          <MentorAssignmentWorkspace
            assignment={selected}
            onDeselect={() => setSelected(null)}
            onEdit={(item) => {
              setEditingAssignment(item);
              setIsFormOpen(true);
            }}
            onPublish={(item) =>
              setConfirmation({ action: "publish", assignment: item })
            }
            onCloseAssignment={(item) =>
              setConfirmation({ action: "close", assignment: item })
            }
            onReopen={(item) => setReopeningAssignment(item)}
            isPublishing={publishMutation.isPending}
            isClosing={closeMutation.isPending}

            // Attachments
            attachments={attachments.data}
            isAttachmentsLoading={attachments.isLoading}
            isAttachmentsError={attachments.isError}
            onAddAttachment={(file) => addAttachmentMutation.mutateAsync(file)}
            isAddingAttachment={addAttachmentMutation.isPending}
            onOpenAttachment={handleOpenAttachment}
            onDeleteAttachment={(attachmentId) =>
              deleteAttachmentMutation.mutate(attachmentId)
            }
            isDeletingAttachment={deleteAttachmentMutation.isPending}

            // Submissions
            submissions={submissions.data}
            submissionPage={submissionPage}
            onSubmissionPageChange={(p) => setSubmissionPage(p)}
            isSubmissionsLoading={submissions.isLoading}
            isSubmissionsError={submissions.isError}
            onOpenGrading={(sub) => setGradingSubmission(sub)}
            onReturnGrade={(sub) => returnGradeMutation.mutate(sub)}
            isReturningGrade={returnGradeMutation.isPending}
            onOpenSubmissionFile={handleOpenSubmissionFile}
          />
        </section>
      </div>

      {/* 4. Modals */}
      {/* Create / Edit Form Modal */}
      <MentorAssignmentFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingAssignment(null);
        }}
        editingAssignment={editingAssignment}
        options={options.data}
        isOptionsLoading={options.isLoading}
        isOptionsError={options.isError}
        isSubmitting={saveMutation.isPending}
        onSubmit={(input, initialFile) =>
          saveMutation.mutate({ input, initialFile })
        }
      />

      {/* Grading Dialog */}
      <MentorGradingDialog
        isOpen={Boolean(gradingSubmission)}
        onClose={() => setGradingSubmission(null)}
        submission={gradingSubmission}
        maxScore={selected?.maxScore ?? 100}
        gradeHistory={gradeHistory.data}
        isGradeHistoryLoading={gradeHistory.isLoading}
        isSubmitting={gradeMutation.isPending}
        onSubmit={(score, feedback, changeReason) =>
          gradeMutation.mutate({ score, feedback, changeReason })
        }
        onOpenFile={handleOpenSubmissionFile}
      />

      {/* Reopen / Extend Deadline Dialog */}
      <MentorReopenDialog
        isOpen={Boolean(reopeningAssignment)}
        onClose={() => setReopeningAssignment(null)}
        assignment={reopeningAssignment}
        isSubmitting={reopenMutation.isPending}
        onSubmit={(newDeadline) => reopenMutation.mutate(newDeadline)}
      />

      {/* Confirm Dialog for Publish / Close actions */}
      <ConfirmDialog
        isOpen={confirmation !== null}
        title={
          confirmation?.action === "publish"
            ? "Đăng bài tập cho học sinh?"
            : "Đóng bài tập?"
        }
        description={
          confirmation?.action === "publish" ? (
            <>
              Bạn sắp đăng <strong>"{confirmation.assignment.title}"</strong> cho lớp học. Sau khi đăng, tài liệu đính kèm sẽ được cố định và học sinh có thể xem, nộp bài.
            </>
          ) : confirmation?.action === "close" ? (
            <>
              Bạn có chắc chắn muốn đóng bài tập <strong>"{confirmation.assignment.title}"</strong>? Bài tập sẽ ngừng nhận bài nộp mới (bạn vẫn có thể gia hạn / mở lại sau).
            </>
          ) : null
        }
        confirmLabel={confirmation?.action === "publish" ? "Đăng bài tập" : "Đóng bài tập"}
        tone={confirmation?.action === "publish" ? "primary" : "danger"}
        isPending={publishMutation.isPending || closeMutation.isPending}
        onClose={() => setConfirmation(null)}
        onConfirm={() => {
          if (!confirmation) return;
          if (confirmation.action === "publish") {
            publishMutation.mutate(confirmation.assignment);
          } else {
            closeMutation.mutate(confirmation.assignment);
          }
        }}
      />
    </div>
  );
}
