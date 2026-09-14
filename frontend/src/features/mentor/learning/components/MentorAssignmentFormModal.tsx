import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  BookOpenCheck,
  CalendarClock,
  FileText,
  FileUp,
  Paperclip,
  Trash2,
  X,
} from "lucide-react";
import { Button, Input } from "@/components/ui";
import {
  ASSIGNMENT_ATTACHMENT_ACCEPT,
  getAssignmentAttachmentError,
} from "@/features/mentor/learning/attachmentPolicy";
import type {
  AssignmentDto,
  AssignmentInput,
  AssignmentOptions,
} from "@/features/mentor/learning/types";

interface MentorAssignmentFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingAssignment: AssignmentDto | null;
  options?: AssignmentOptions;
  isOptionsLoading?: boolean;
  isOptionsError?: boolean;
  isSubmitting: boolean;
  onSubmit: (input: AssignmentInput, initialFile?: File | null) => void;
}

const toLocalDateTime = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

export function MentorAssignmentFormModal({
  isOpen,
  onClose,
  editingAssignment,
  options,
  isOptionsLoading,
  isOptionsError,
  isSubmitting,
  onSubmit,
}: MentorAssignmentFormModalProps) {
  const [classId, setClassId] = useState<number>(0);
  const [skillAreaId, setSkillAreaId] = useState<number>(0);
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [deadline, setDeadline] = useState("");
  const [maxScore, setMaxScore] = useState(100);
  const [maxSubmissionFiles, setMaxSubmissionFiles] = useState(1);
  const [allowResubmission, setAllowResubmission] = useState(false);
  const [maxResubmissionCount, setMaxResubmissionCount] = useState(1);
  const [initialFile, setInitialFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);

  // Initialize or reset form when modal opens
  useEffect(() => {
    if (isOpen) {
      setFormError(null);
      setInitialFile(null);
      setFileInputKey((k) => k + 1);

      if (editingAssignment) {
        setClassId(editingAssignment.classId);
        setSkillAreaId(editingAssignment.skillAreaId);
        setTitle(editingAssignment.title);
        setInstructions(editingAssignment.instructions ?? "");
        setDeadline(toLocalDateTime(editingAssignment.deadline));
        setMaxScore(editingAssignment.maxScore);
        setMaxSubmissionFiles(editingAssignment.maxSubmissionFiles);
        setAllowResubmission(editingAssignment.allowResubmission);
        setMaxResubmissionCount(editingAssignment.maxResubmissionCount || 1);
      } else {
        // Defaults for create
        const defaultClass = options?.classes?.[0]?.id ?? 0;
        const defaultSkill = options?.skillAreas?.[0]?.id ?? 0;
        setClassId(defaultClass);
        setSkillAreaId(defaultSkill);
        setTitle("");
        setInstructions("");
        // Default deadline: tomorrow at 23:59
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        tomorrow.setHours(23, 59, 0, 0);
        setDeadline(toLocalDateTime(tomorrow.toISOString()));
        setMaxScore(100);
        setMaxSubmissionFiles(1);
        setAllowResubmission(false);
        setMaxResubmissionCount(1);
      }
    }
  }, [isOpen, editingAssignment, options]);

  // Handle ESC key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!classId) {
      setFormError("Vui lòng chọn lớp học.");
      return;
    }
    if (!skillAreaId) {
      setFormError("Vui lòng chọn kỹ năng.");
      return;
    }
    if (!title.trim()) {
      setFormError("Vui lòng nhập tiêu đề bài tập.");
      return;
    }
    const dlDate = new Date(deadline);
    if (!deadline || Number.isNaN(dlDate.getTime())) {
      setFormError("Vui lòng chọn hạn nộp hợp lệ.");
      return;
    }
    if (dlDate <= new Date()) {
      setFormError("Hạn nộp phải là một thời điểm trong tương lai.");
      return;
    }
    if (maxScore <= 0) {
      setFormError("Điểm tối đa phải lớn hơn 0.");
      return;
    }
    if (maxSubmissionFiles < 1) {
      setFormError("Số file tối đa học sinh được nộp phải từ 1 trở lên.");
      return;
    }
    if (allowResubmission && (maxResubmissionCount < 1 || maxResubmissionCount > 2)) {
      setFormError("Số lần thay bài phải từ 1 đến 2.");
      return;
    }
    if (initialFile) {
      const fileError = getAssignmentAttachmentError(initialFile);
      if (fileError) {
        setFormError(fileError);
        return;
      }
    }

    const payload: AssignmentInput = {
      classId,
      skillAreaId,
      title: title.trim(),
      instructions: instructions.trim() || undefined,
      deadline: dlDate.toISOString(),
      maxScore,
      allowLateSubmission: false,
      latePenaltyPercent: 0,
      allowResubmission,
      maxResubmissionCount: allowResubmission ? maxResubmissionCount : 0,
      maxSubmissionFiles,
    };

    onSubmit(payload, initialFile);
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-assignment-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />

      {/* Modal Card */}
      <div className="relative flex max-h-[92vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 bg-gradient-to-r from-emerald-50 via-teal-50/40 to-white px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <BookOpenCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {editingAssignment ? "Chỉnh sửa bài tập" : "Soạn bài tập mới"}
              </p>
              <h2
                id="modal-assignment-title"
                className="text-base font-black text-slate-900 sm:text-lg"
              >
                {editingAssignment ? editingAssignment.title : "Tạo bản nháp bài tập"}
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

        {/* Scrollable Form Body */}
        <form
          id="assignment-modal-form"
          noValidate
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {/* Error Banner */}
          {formError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{formError}</span>
            </div>
          )}

          {/* Section 1: Class & Skill Area */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <label
                htmlFor="assign-class"
                className="block text-xs font-bold text-slate-700"
              >
                Lớp học <span className="text-emerald-600">*</span>
              </label>
              <select
                id="assign-class"
                value={classId || ""}
                disabled={Boolean(editingAssignment) || isSubmitting || isOptionsLoading}
                onChange={(e) => setClassId(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50 disabled:text-slate-500"
              >
                <option value="">— Chọn lớp học —</option>
                {(options?.classes ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="assign-skill"
                className="block text-xs font-bold text-slate-700"
              >
                Kỹ năng <span className="text-emerald-600">*</span>
              </label>
              <select
                id="assign-skill"
                value={skillAreaId || ""}
                disabled={isSubmitting || isOptionsLoading}
                onChange={(e) => setSkillAreaId(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
              >
                <option value="">— Chọn kỹ năng —</option>
                {(options?.skillAreas ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Section 2: Title */}
          <Input
            label="Tiêu đề bài tập *"
            maxLength={255}
            disabled={isSubmitting}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ví dụ: Unit 4 - Writing Exercise: Describing Your Hometown"
          />

          {/* Section 3: Deadline & Max Score */}
          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Hạn nộp bài *"
              type="datetime-local"
              disabled={isSubmitting}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />

            <Input
              label="Điểm tối đa *"
              type="number"
              min={1}
              max={100}
              step="0.01"
              disabled={isSubmitting}
              value={maxScore}
              onChange={(e) => setMaxScore(Number(e.target.value))}
            />
          </div>

          {/* Section 4: Instructions */}
          <div className="space-y-1">
            <label
              htmlFor="assign-instructions"
              className="block text-xs font-bold text-slate-700"
            >
              Hướng dẫn làm bài
            </label>
            <textarea
              id="assign-instructions"
              rows={3}
              disabled={isSubmitting}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Nêu rõ yêu cầu chi tiết, định dạng file, tiêu chí đánh giá..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/15 disabled:bg-slate-50"
            />
          </div>

          {/* Section 5: Submission Policy */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 space-y-3">
            <p className="text-xs font-bold text-slate-800">Quy định nộp bài</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Số file tối đa học sinh được nộp"
                type="number"
                min={1}
                max={5}
                disabled={isSubmitting}
                value={maxSubmissionFiles}
                onChange={(e) => setMaxSubmissionFiles(Number(e.target.value))}
              />

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowResubmission}
                    disabled={isSubmitting}
                    onChange={(e) => setAllowResubmission(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Cho phép nộp lại / thay bài trước hạn</span>
                </label>

                {allowResubmission && (
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span>Số lần thay bài:</span>
                    <select
                      value={maxResubmissionCount}
                      disabled={isSubmitting}
                      onChange={(e) => setMaxResubmissionCount(Number(e.target.value))}
                      className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold"
                    >
                      <option value={1}>1 lần</option>
                      <option value={2}>2 lần (tối đa)</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Section 6: File Attachment (Crucial for seamless flow!) */}
          {!editingAssignment && (
            <div className="rounded-xl border border-emerald-200/90 bg-emerald-50/40 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Paperclip className="h-4 w-4 text-emerald-700" />
                  <span className="text-xs font-bold text-emerald-950">
                    File đề bài / tài liệu đính kèm (Tùy chọn)
                  </span>
                </div>
                <span className="text-[11px] text-emerald-700 font-medium">
                  Tài liệu, hình ảnh hoặc MP4 (Tối đa 10 MB)
                </span>
              </div>

              {initialFile ? (
                <div className="flex items-center justify-between rounded-xl border border-emerald-300 bg-white p-2.5 shadow-2xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span className="truncate text-xs font-bold text-slate-800">
                      {initialFile.name}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      ({(initialFile.size / 1024 / 1024).toFixed(2)} MB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setInitialFile(null);
                      setFileInputKey((k) => k + 1);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                    title="Xóa file đã chọn"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <div>
                  <input
                    key={fileInputKey}
                    id="assign-initial-file"
                    type="file"
                    accept={ASSIGNMENT_ATTACHMENT_ACCEPT}
                    disabled={isSubmitting}
                    onChange={(event) => {
                      const file = event.target.files?.[0] ?? null;
                      if (!file) return;
                      const fileError = getAssignmentAttachmentError(file);
                      if (fileError) {
                        setFormError(fileError);
                        setFileInputKey((key) => key + 1);
                        return;
                      }
                      setFormError(null);
                      setInitialFile(file);
                    }}
                    className="hidden"
                  />
                  <label
                    htmlFor="assign-initial-file"
                    className="flex flex-col items-center justify-center rounded-xl border border-dashed border-emerald-300 bg-white/80 p-4 text-center cursor-pointer transition hover:bg-emerald-50/60 hover:border-emerald-400"
                  >
                    <FileUp className="h-6 w-6 text-emerald-600 mb-1" />
                    <span className="text-xs font-bold text-slate-800">
                      Bấm vào đây để chọn file đề bài
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      File sẽ được tự động tải lên và gắn vào bài tập ngay sau khi lưu bản nháp
                    </span>
                  </label>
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
            form="assignment-modal-form"
            size="sm"
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
            isLoading={isSubmitting}
            leadingIcon={<BookOpenCheck className="h-4 w-4" />}
          >
            {editingAssignment ? "Cập nhật bài tập" : "Lưu bản nháp bài tập"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
