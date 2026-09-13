import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, CalendarClock, Clock, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import type { AssignmentDto } from "@/features/mentor/learning/types";

interface MentorReopenDialogProps {
  isOpen: boolean;
  onClose: () => void;
  assignment: AssignmentDto | null;
  isSubmitting: boolean;
  onSubmit: (newDeadline: string) => void;
}

const toLocalDateTime = (value: string) => {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};

export function MentorReopenDialog({
  isOpen,
  onClose,
  assignment,
  isSubmitting,
  onSubmit,
}: MentorReopenDialogProps) {
  const [newDeadline, setNewDeadline] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      // Default new deadline to tomorrow 23:59
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(23, 59, 0, 0);
      setNewDeadline(toLocalDateTime(tomorrow.toISOString()));
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !assignment) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const date = new Date(newDeadline);
    if (!newDeadline || Number.isNaN(date.getTime())) {
      setError("Vui lòng chọn thời hạn hợp lệ.");
      return;
    }
    if (date <= new Date()) {
      setError("Thời hạn mới phải là một thời điểm trong tương lai.");
      return;
    }
    onSubmit(date.toISOString());
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-reopen-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
        onClick={() => {
          if (!isSubmitting) onClose();
        }}
      />

      {/* Modal Box */}
      <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6 overflow-hidden">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <CalendarClock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
                Gia hạn bài tập
              </p>
              <h2
                id="modal-reopen-title"
                className="text-base font-black text-slate-900 sm:text-lg"
              >
                Mở lại bài tập
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-xs text-slate-600 leading-relaxed">
          Gia hạn bài tập <strong>"{assignment.title}"</strong> cho lớp{" "}
          <span className="font-semibold text-slate-800">{assignment.className}</span>. Học sinh sẽ có thể tiếp tục nộp bài cho đến thời hạn mới này.
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-semibold text-red-700"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          <Input
            label="Thời hạn mới (Deadline) *"
            type="datetime-local"
            disabled={isSubmitting}
            value={newDeadline}
            onChange={(e) => setNewDeadline(e.target.value)}
          />

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              isLoading={isSubmitting}
              leadingIcon={<Clock className="h-4 w-4" />}
            >
              Xác nhận mở lại
            </Button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
