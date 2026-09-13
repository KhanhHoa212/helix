import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  Clock3,
  Download,
  FileCheck,
  FileText,
  History,
  User,
  X,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import type {
  GradeHistoryDto,
  SubmissionDto,
} from "@/features/mentor/learning/types";
import { getSubmissionStatusConfig } from "./assignmentStatus";

interface MentorGradingDialogProps {
  isOpen: boolean;
  onClose: () => void;
  submission: SubmissionDto | null;
  maxScore: number;
  gradeHistory?: GradeHistoryDto[];
  isGradeHistoryLoading?: boolean;
  isSubmitting: boolean;
  onSubmit: (score: number, feedback: string, changeReason?: string) => void;
  onOpenFile: (submissionId: number, fileId: number) => void;
}

export function MentorGradingDialog({
  isOpen,
  onClose,
  submission,
  maxScore,
  gradeHistory,
  isGradeHistoryLoading,
  isSubmitting,
  onSubmit,
  onOpenFile,
}: MentorGradingDialogProps) {
  const [score, setScore] = useState<number>(0);
  const [feedback, setFeedback] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    if (isOpen && submission) {
      setError(null);
      setShowHistory(false);
      if (submission.currentGrade) {
        setScore(submission.currentGrade.score);
        setFeedback(submission.currentGrade.feedback ?? "");
        setChangeReason("");
      } else {
        setScore(maxScore);
        setFeedback("");
        setChangeReason("");
      }
    }
  }, [isOpen, submission, maxScore]);

  // Handle ESC
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !submission) return null;

  const statusConfig = getSubmissionStatusConfig(submission.status);
  const isEditing = Boolean(submission.currentGrade);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (score < 0 || score > maxScore) {
      setError(`Điểm phải nằm trong khoảng từ 0 đến ${maxScore}.`);
      return;
    }
    if (!feedback.trim()) {
      setError("Vui lòng nhập nhận xét cho học sinh (Bắt buộc theo BR-24).");
      return;
    }
    if (isEditing && !changeReason.trim()) {
      setError("Vui lòng nhập lý do sửa điểm (Bắt buộc theo quy định BR-25).");
      return;
    }

    onSubmit(score, feedback.trim(), isEditing ? changeReason.trim() : undefined);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-grading-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />

      {/* Modal Content */}
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-emerald-50 via-teal-50/40 to-white px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800 font-bold">
              {submission.studentName.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                  {isEditing ? "Chỉnh sửa điểm" : "Chấm bài nộp"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.2 text-[10px] font-bold ${statusConfig.badgeClass}`}
                >
                  {statusConfig.icon}
                  <span>{statusConfig.label}</span>
                </span>
              </div>
              <h2
                id="modal-grading-title"
                className="text-base font-black text-slate-900 sm:text-lg"
              >
                {submission.studentName} · Lần {submission.attemptNumber}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng biểu mẫu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600 transition-colors disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          id="grading-modal-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {/* Student submission preview box */}
          <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Nội dung bài nộp của học sinh
            </p>

            {submission.textResponse ? (
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-800 whitespace-pre-wrap leading-relaxed">
                {submission.textResponse}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                (Học sinh không nhập nội dung chữ)
              </p>
            )}

            {/* Attached submission files */}
            {submission.files && submission.files.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-bold text-slate-600">
                  File bài nộp ({submission.files.length} file):
                </p>
                <div className="flex flex-wrap gap-2">
                  {submission.files.map((file) => (
                    <button
                      key={file.id}
                      type="button"
                      onClick={() => onOpenFile(submission.id, file.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 transition hover:bg-sky-100 shadow-2xs"
                    >
                      <Download className="h-3.5 w-3.5 text-sky-600" />
                      <span>{file.fileName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Score & Feedback Form */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label={`Điểm số (Thang điểm ${maxScore}) *`}
              type="number"
              min={0}
              max={maxScore}
              step="0.01"
              disabled={isSubmitting}
              value={score}
              onChange={(e) => setScore(Number(e.target.value))}
            />

            {submission.submittedAt && (
              <div className="flex flex-col justify-center text-xs text-slate-500">
                <span className="font-semibold text-slate-700">Thời điểm nộp:</span>
                <span className="mt-1 flex items-center gap-1 text-slate-600">
                  <Clock3 className="h-3.5 w-3.5 text-slate-400" />
                  {new Date(submission.submittedAt).toLocaleString("vi-VN")}
                </span>
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="grade-feedback"
              className="block text-xs font-bold text-slate-700"
            >
              Nhận xét chi tiết cho học sinh <span className="text-emerald-600">*</span>
            </label>
            <textarea
              id="grade-feedback"
              rows={3}
              disabled={isSubmitting}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Chỉ ra ưu điểm, lỗi cần khắc phục và gợi ý cải thiện..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
            />
          </div>

          {isEditing && (
            <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <label
                htmlFor="grade-change-reason"
                className="block text-xs font-bold text-amber-900"
              >
                Lý do sửa điểm <span className="text-red-600">*</span> (BR-25)
              </label>
              <input
                id="grade-change-reason"
                type="text"
                disabled={isSubmitting}
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                placeholder="Ví dụ: Chấm sót phần nghe Unit 4 / Học sinh giải trình hợp lệ"
                className="h-9 w-full rounded-lg border border-amber-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20 disabled:bg-slate-50"
              />
              <p className="text-[11px] text-amber-700">
                Toàn bộ lịch sử thay đổi điểm sẽ được lưu lại để phục vụ phúc khảo và kiểm tra.
              </p>
            </div>
          )}

          {/* Grade History Accordion */}
          {isEditing && (
            <div className="border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setShowHistory(!showHistory)}
                className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-emerald-700 transition-colors"
              >
                <History className="h-3.5 w-3.5" />
                <span>{showHistory ? "Ẩn lịch sử chấm điểm" : "Xem lịch sử các lần chấm trước"}</span>
              </button>

              {showHistory && (
                <div className="mt-2 space-y-2">
                  {isGradeHistoryLoading && (
                    <p className="text-xs text-slate-400">Đang tải lịch sử chấm...</p>
                  )}
                  {gradeHistory && gradeHistory.length > 0 ? (
                    gradeHistory.map((item, idx) => (
                      <div
                        key={item.id ?? idx}
                        className="rounded-xl border border-slate-200 bg-white p-3 text-xs space-y-1 shadow-2xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-slate-900">
                            {item.score}/{maxScore} điểm {item.isCurrent ? "· (Hiện hành)" : ""}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(item.gradedAt).toLocaleString("vi-VN")}
                          </span>
                        </div>
                        <p className="text-slate-600 italic">"{item.feedback}"</p>
                        {item.changeReason && (
                          <p className="text-[11px] font-semibold text-amber-700">
                            Lý do sửa: {item.changeReason}
                          </p>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-slate-400">Chưa có lịch sử thay đổi nào.</p>
                  )}
                </div>
              )}
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/80 px-5 py-3.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isSubmitting}
            onClick={onClose}
          >
            Hủy
          </Button>
          <Button
            type="submit"
            form="grading-modal-form"
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            isLoading={isSubmitting}
            leadingIcon={<FileCheck className="h-4 w-4" />}
          >
            {isEditing ? "Lưu thay đổi điểm" : "Lưu điểm & Nhận xét"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
