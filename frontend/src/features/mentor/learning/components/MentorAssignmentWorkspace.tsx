import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileCheck2,
  FileEdit,
  FileText,
  FileUp,
  Info,
  Layers,
  Paperclip,
  Pencil,
  Plus,
  RotateCcw,
  Send,
  SquareX,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Button, ConfirmDialog } from "@/components/ui";
import {
  ASSIGNMENT_ATTACHMENT_ACCEPT,
  getAssignmentAttachmentError,
} from "@/features/mentor/learning/attachmentPolicy";
import type {
  AssignmentAttachmentDto,
  AssignmentDto,
  SubmissionDto,
  SubmissionPage,
} from "@/features/mentor/learning/types";
import {
  getAssignmentStatusConfig,
  getSubmissionStatusConfig,
} from "./assignmentStatus";

interface MentorAssignmentWorkspaceProps {
  assignment: AssignmentDto | null;
  onDeselect: () => void;
  onEdit: (assignment: AssignmentDto) => void;
  onPublish: (assignment: AssignmentDto) => void;
  onCloseAssignment: (assignment: AssignmentDto) => void;
  onReopen: (assignment: AssignmentDto) => void;
  isPublishing?: boolean;
  isClosing?: boolean;

  // Attachments
  attachments?: AssignmentAttachmentDto[];
  isAttachmentsLoading?: boolean;
  isAttachmentsError?: boolean;
  onAddAttachment: (file: File) => Promise<unknown>;
  isAddingAttachment?: boolean;
  onOpenAttachment: (attachmentId: number) => void;
  onDeleteAttachment: (attachmentId: number) => void;
  isDeletingAttachment?: boolean;

  // Submissions
  submissions?: SubmissionPage;
  submissionPage: number;
  onSubmissionPageChange: (page: number) => void;
  isSubmissionsLoading?: boolean;
  isSubmissionsError?: boolean;
  onOpenGrading: (submission: SubmissionDto) => void;
  onReturnGrade: (submission: SubmissionDto) => void;
  isReturningGrade?: boolean;
  onOpenSubmissionFile: (submissionId: number, fileId: number) => void;
}

export function MentorAssignmentWorkspace({
  assignment,
  onDeselect,
  onEdit,
  onPublish,
  onCloseAssignment,
  onReopen,
  isPublishing = false,
  isClosing = false,

  attachments = [],
  isAttachmentsLoading = false,
  isAttachmentsError = false,
  onAddAttachment,
  isAddingAttachment = false,
  onOpenAttachment,
  onDeleteAttachment,
  isDeletingAttachment = false,

  submissions,
  submissionPage,
  onSubmissionPageChange,
  isSubmissionsLoading = false,
  isSubmissionsError = false,
  onOpenGrading,
  onReturnGrade,
  isReturningGrade = false,
  onOpenSubmissionFile,
}: MentorAssignmentWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<"overview" | "submissions" | "settings">("overview");
  const [newAttachmentFile, setNewAttachmentFile] = useState<File | null>(null);
  const [attachmentInputKey, setAttachmentInputKey] = useState(0);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [deletingAttachment, setDeletingAttachment] = useState<AssignmentAttachmentDto | null>(null);

  // If no assignment selected, render inviting empty state
  if (!assignment) {
    return (
      <div className="flex h-full min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white/60 p-8 text-center shadow-2xs">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 shadow-xs mb-3">
          <BookOpen className="h-7 w-7" />
        </div>
        <h3 className="text-base font-black text-slate-800">
          Chưa chọn bài tập nào
        </h3>
        <p className="mt-1 max-w-sm text-xs text-slate-500 leading-relaxed">
          Chọn một bài tập từ danh sách bên trái để quản lý file đính kèm, theo dõi bài nộp của học sinh và thực hiện chấm điểm.
        </p>
      </div>
    );
  }

  const statusConfig = getAssignmentStatusConfig(assignment.status, assignment.isPastDue);
  const isDraft = assignment.status === "Draft";
  const isPublished = assignment.status === "Published";
  const isPastDueOrClosed =
    assignment.status === "PastDue" || assignment.status === "Closed";
  const isBeforeDeadline = new Date() < new Date(assignment.deadline);

  const formattedDeadline = new Date(assignment.deadline).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const handleUploadAttachment = async (e: FormEvent) => {
    e.preventDefault();
    if (!newAttachmentFile) return;
    const fileError = getAssignmentAttachmentError(newAttachmentFile);
    if (fileError) {
      setAttachmentError(fileError);
      return;
    }
    setAttachmentError(null);
    try {
      await onAddAttachment(newAttachmentFile);
      setNewAttachmentFile(null);
      setAttachmentInputKey((k) => k + 1);
    } catch {
      // The parent mutation displays the server error and keeps the file selected for retry.
    }
  };

  const submissionItems = submissions?.items ?? [];
  const submissionTotalPages = Math.max(submissions?.totalPages ?? 1, 1);
  const gradedCount = submissionItems.filter((s) => s.currentGrade).length;

  return (
    <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
      {/* 1. Workspace Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200/80 bg-gradient-to-r from-emerald-50/70 via-teal-50/40 to-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                Workspace Bài tập
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusConfig.badgeClass}`}
              >
                {statusConfig.icon}
                <span>{statusConfig.label}</span>
              </span>
            </div>

            <h2
              className="mt-1 truncate text-base font-black text-slate-900 sm:text-lg"
              title={assignment.title}
            >
              {assignment.title}
            </h2>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
              <span className="font-semibold text-emerald-800">
                {assignment.className}
              </span>
              <span className="text-slate-300">·</span>
              <span className="rounded-md bg-emerald-100/60 px-1.5 py-0.2 text-[11px] font-bold text-emerald-800">
                {assignment.skillAreaName}
              </span>
              <span className="text-slate-300">·</span>
              <span className="flex items-center gap-1 text-slate-600">
                <CalendarClock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                Hạn: {formattedDeadline}
              </span>
            </div>
          </div>

          {/* Quick Actions & Close */}
          <div className="flex items-center gap-2 shrink-0">
            {/* If Draft: Edit & Publish buttons */}
            {isDraft && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-2.5 text-xs"
                  onClick={() => onEdit(assignment)}
                  leadingIcon={<Pencil className="h-3.5 w-3.5" />}
                >
                  Sửa
                </Button>
                <Button
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white h-8 px-3 text-xs"
                  isLoading={isPublishing}
                  onClick={() => onPublish(assignment)}
                  leadingIcon={<Send className="h-3.5 w-3.5" />}
                >
                  Đăng bài
                </Button>
              </>
            )}

            {/* If Published: Close button */}
            {isPublished && !assignment.isPastDue && (
              <Button
                size="sm"
                variant="danger"
                className="h-8 px-2.5 text-xs"
                isLoading={isClosing}
                onClick={() => onCloseAssignment(assignment)}
                leadingIcon={<SquareX className="h-3.5 w-3.5" />}
              >
                Đóng bài
              </Button>
            )}

            {/* If Past Due or Closed: Reopen button */}
            {isPastDueOrClosed && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 px-2.5 text-xs border-amber-300 bg-amber-50/60 text-amber-800 hover:bg-amber-100"
                onClick={() => onReopen(assignment)}
                leadingIcon={<RotateCcw className="h-3.5 w-3.5" />}
              >
                Gia hạn
              </Button>
            )}

            <button
              type="button"
              onClick={onDeselect}
              aria-label="Đóng workspace"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 2. Workspace Tabs */}
      <div className="flex border-b border-slate-200 bg-slate-50/50 px-4">
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`relative flex items-center gap-1.5 py-2.5 px-3 text-xs font-bold transition-colors ${
            activeTab === "overview"
              ? "text-emerald-700 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-emerald-600"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Paperclip className="h-3.5 w-3.5" />
          <span>Tài liệu & Đề bài</span>
          {attachments.length > 0 && (
            <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800">
              {attachments.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("submissions")}
          className={`relative flex items-center gap-1.5 py-2.5 px-3 text-xs font-bold transition-colors ${
            activeTab === "submissions"
              ? "text-emerald-700 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-emerald-600"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          <span>Bài nộp & Chấm điểm</span>
          {submissions && (
            <span className="rounded-full bg-sky-100 px-1.5 py-0.2 text-[10px] font-bold text-sky-800">
              {submissions.totalCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          className={`relative flex items-center gap-1.5 py-2.5 px-3 text-xs font-bold transition-colors ${
            activeTab === "settings"
              ? "text-emerald-700 after:absolute after:bottom-0 after:left-0 after:right-0 after:h-0.5 after:bg-emerald-600"
              : "text-slate-500 hover:text-slate-800"
          }`}
        >
          <Info className="h-3.5 w-3.5" />
          <span>Quy định & Cài đặt</span>
        </button>
      </div>

      {/* 3. Tab Body */}
      <div className="p-4 sm:p-5">
        {/* TAB 1: Overview & Attachments */}
        {activeTab === "overview" && (
          <div className="space-y-4">
            {/* Instructions box */}
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/50 p-4 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Hướng dẫn làm bài
              </p>
              {assignment.instructions ? (
                <div className="rounded-lg border border-slate-200/80 bg-white p-3.5 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed shadow-2xs">
                  {assignment.instructions}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Chưa có hướng dẫn chi tiết cho bài tập này.
                </p>
              )}
            </div>

            {/* Policy summary badges */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center shadow-2xs">
                <p className="text-[11px] text-slate-500">Thang điểm</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  {assignment.maxScore} điểm
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center shadow-2xs">
                <p className="text-[11px] text-slate-500">Số file nộp</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  Tối đa {assignment.maxSubmissionFiles} file
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center shadow-2xs">
                <p className="text-[11px] text-slate-500">Nộp lại trước hạn</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  {assignment.allowResubmission
                    ? `${assignment.maxResubmissionCount} lần`
                    : "Không"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-white p-2.5 text-center shadow-2xs">
                <p className="text-[11px] text-slate-500">Nộp muộn</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">
                  {assignment.allowLateSubmission ? "Cho phép" : "Không"}
                </p>
              </div>
            </div>

            {/* Attached files section */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-emerald-600" />
                  <h3 className="text-xs font-bold text-slate-900">
                    Tài liệu đề bài đính kèm
                  </h3>
                </div>
                {isDraft && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    (Có thể thêm tài liệu khi là bản nháp)
                  </span>
                )}
              </div>

              {/* Notice when published */}
              {!isDraft && (
                <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-800">
                  <Info className="h-4 w-4 shrink-0 text-sky-600" />
                  <span>
                    Bài tập đã được giao. Tài liệu đính kèm đã cố định để bảo đảm sự nhất quán cho học sinh.
                  </span>
                </div>
              )}

              {/* Attachments List */}
              {isAttachmentsLoading && (
                <p className="text-xs text-slate-400">Đang tải danh sách tài liệu...</p>
              )}
              {isAttachmentsError && (
                <p className="text-xs text-red-600">Không tải được tài liệu đính kèm.</p>
              )}

              {!isAttachmentsLoading && attachments.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-4 text-center">
                  <p className="text-xs text-slate-500">
                    Bài tập này chưa có file đề bài đính kèm.
                  </p>
                </div>
              )}

              {attachments.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs hover:border-emerald-300 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-800">
                        {file.fileName}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {new Date(file.createdAt).toLocaleString("vi-VN")}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => onOpenAttachment(file.id)}
                      leadingIcon={<Download className="h-3 w-3" />}
                    >
                      Mở file
                    </Button>
                    {isDraft && (
                      <Button
                        size="sm"
                        variant="danger"
                        className="h-7 px-2.5 text-xs"
                        disabled={isDeletingAttachment}
                        onClick={() => setDeletingAttachment(file)}
                        leadingIcon={<Trash2 className="h-3 w-3" />}
                      >
                        Xóa
                      </Button>
                    )}
                  </div>
                </div>
              ))}

              {/* Add Attachment Form (Only for Draft) */}
              {isDraft && (
                <form
                  onSubmit={handleUploadAttachment}
                  className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-3 mt-3"
                >
                  <p className="text-xs font-bold text-emerald-950">
                    Thêm file đề bài bổ sung
                  </p>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      key={attachmentInputKey}
                      type="file"
                      accept={ASSIGNMENT_ATTACHMENT_ACCEPT}
                      disabled={isAddingAttachment}
                      onChange={(event) => {
                        const file = event.target.files?.[0] ?? null;
                        setNewAttachmentFile(file);
                        setAttachmentError(file ? getAssignmentAttachmentError(file) : null);
                      }}
                      className="block w-full text-xs text-slate-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-100 file:text-emerald-800 hover:file:bg-emerald-200 cursor-pointer"
                    />

                    <Button
                      type="submit"
                      size="sm"
                      disabled={!newAttachmentFile}
                      isLoading={isAddingAttachment}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white shrink-0 text-xs h-8 px-3"
                      leadingIcon={<FileUp className="h-3.5 w-3.5" />}
                    >
                      Đính kèm file
                    </Button>
                  </div>
                  {attachmentError && (
                    <p role="alert" className="text-xs font-semibold text-red-600">
                      {attachmentError}
                    </p>
                  )}
                </form>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Submissions & Grading */}
        {activeTab === "submissions" && (
          <div className="space-y-4">
            {/* Notice if before deadline */}
            {isBeforeDeadline && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Hạn nộp chưa kết thúc (đến {formattedDeadline}). Chức năng chấm điểm chính thức sẽ được kích hoạt sau deadline để bảo đảm tính khách quan.
                </span>
              </div>
            )}

            {/* Submissions Stats Strip */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-2xs">
                <Users className="h-4 w-4 text-emerald-600" />
                <span className="text-slate-500 font-medium">Tổng bài nộp:</span>
                <span className="font-bold text-slate-900">
                  {submissions?.totalCount ?? 0}
                </span>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-xs shadow-2xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-800 font-medium">Đã chấm:</span>
                <span className="font-bold text-emerald-900">{gradedCount}</span>
              </div>
            </div>

            {/* Submissions List */}
            {isSubmissionsLoading && (
              <p className="text-xs text-slate-400">Đang tải danh sách bài nộp...</p>
            )}
            {isSubmissionsError && (
              <p className="text-xs text-red-600">Không tải được danh sách bài nộp.</p>
            )}

            {!isSubmissionsLoading && submissionItems.length === 0 && (
              <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                <p className="text-xs text-slate-500">
                  Chưa có học sinh nào nộp bài cho bài tập này.
                </p>
              </div>
            )}

            <div className="space-y-2.5">
              {submissionItems.map((submission) => {
                const subStatusConfig = getSubmissionStatusConfig(submission.status);
                const hasGrade = Boolean(submission.currentGrade);

                return (
                  <div
                    key={submission.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-2xs transition-colors hover:border-emerald-200 sm:flex-row sm:items-center"
                  >
                    {/* Left: Student & submission details */}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-black text-slate-900 sm:text-sm">
                          {submission.studentName}
                        </span>
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.2 text-[10px] font-bold text-slate-600">
                          Lần {submission.attemptNumber}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.2 text-[10px] font-bold ${subStatusConfig.badgeClass}`}
                        >
                          {subStatusConfig.icon}
                          <span>{subStatusConfig.label}</span>
                        </span>
                      </div>

                      {/* Text preview */}
                      {submission.textResponse && (
                        <p className="truncate text-xs text-slate-500">
                          {submission.textResponse}
                        </p>
                      )}

                      {/* Submitted files buttons */}
                      {submission.files && submission.files.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {submission.files.map((file) => (
                            <button
                              key={file.id}
                              type="button"
                              onClick={() => onOpenSubmissionFile(submission.id, file.id)}
                              className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 transition"
                            >
                              <Download className="h-3 w-3" />
                              <span className="truncate max-w-[140px]">{file.fileName}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Current grade review */}
                      {hasGrade && (
                        <div className="flex items-center gap-2 text-xs pt-0.5">
                          <span className="font-bold text-emerald-800">
                            Điểm: {submission.currentGrade!.score}/{assignment.maxScore}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500 truncate italic max-w-xs">
                            "{submission.currentGrade!.feedback}"
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Right: Actions (Grade / Edit & Return grade) */}
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant={hasGrade ? "outline" : "primary"}
                        disabled={isBeforeDeadline}
                        className={`h-8 px-3 text-xs ${
                          !hasGrade && !isBeforeDeadline
                            ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                            : ""
                        }`}
                        onClick={() => onOpenGrading(submission)}
                        leadingIcon={<Pencil className="h-3.5 w-3.5" />}
                      >
                        {hasGrade ? "Sửa điểm" : "Chấm điểm"}
                      </Button>

                      {/* Return grade button (BR-24) */}
                      {submission.status === "Graded" && (
                        <Button
                          size="sm"
                          className="bg-indigo-600 hover:bg-indigo-700 text-white h-8 px-2.5 text-xs"
                          isLoading={isReturningGrade}
                          onClick={() => onReturnGrade(submission)}
                          leadingIcon={<Send className="h-3.5 w-3.5" />}
                        >
                          Trả kết quả
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Submissions Pagination */}
            {submissionTotalPages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                <span className="text-slate-500">
                  Trang {submissions?.pageNumber} / {submissionTotalPages} ({submissions?.totalCount} bài nộp)
                </span>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 w-7 p-0"
                    disabled={!submissions?.hasPreviousPage || isSubmissionsLoading}
                    onClick={() => onSubmissionPageChange(Math.max(1, submissionPage - 1))}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 w-7 p-0"
                    disabled={!submissions?.hasNextPage || isSubmissionsLoading}
                    onClick={() => onSubmissionPageChange(submissionPage + 1)}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Settings & Details */}
        {activeTab === "settings" && (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-slate-200/90 bg-white p-4 space-y-3">
              <h4 className="font-bold text-slate-800 text-sm">
                Chi tiết quy định bài tập
              </h4>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Lớp học</p>
                  <p className="font-bold text-slate-900 mt-0.5">{assignment.className}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Kỹ năng mục tiêu</p>
                  <p className="font-bold text-slate-900 mt-0.5">{assignment.skillAreaName}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Điểm số tối đa</p>
                  <p className="font-bold text-slate-900 mt-0.5">{assignment.maxScore} điểm</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Hạn chót nộp bài</p>
                  <p className="font-bold text-slate-900 mt-0.5">{formattedDeadline}</p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Quy định nộp lại (Resubmission)</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {assignment.allowResubmission
                      ? `Cho phép thay bài tối đa ${assignment.maxResubmissionCount} lần trước hạn`
                      : "Không cho phép thay bài sau lần nộp đầu tiên"}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50">
                  <p className="text-slate-500 font-medium">Số file nộp tối đa</p>
                  <p className="font-bold text-slate-900 mt-0.5">
                    {assignment.maxSubmissionFiles} file
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={deletingAttachment !== null}
        title="Xóa file đính kèm?"
        description={deletingAttachment ? <><strong>{deletingAttachment.fileName}</strong> sẽ bị xóa khỏi bài tập và không thể khôi phục.</> : null}
        confirmLabel="Xóa file"
        tone="danger"
        isPending={isDeletingAttachment}
        onClose={() => setDeletingAttachment(null)}
        onConfirm={() => {
          if (!deletingAttachment) return;
          onDeleteAttachment(deletingAttachment.id);
          setDeletingAttachment(null);
        }}
      />
    </div>
  );
}
