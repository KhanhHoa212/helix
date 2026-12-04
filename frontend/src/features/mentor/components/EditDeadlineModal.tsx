import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";

import { useTranslation } from "@/shared/i18n";

import React, { useRef, useState } from "react";
import { Clock, Save, X } from "lucide-react";
import { Button, Toast } from "@/components/ui";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { normalizeApiError } from "@/shared/api/apiError";
import type { Assignment } from "@/features/assignments/types";
import type { MentorFeedback as FeedbackMessage } from "@/features/mentor/i18n";
import { toDateTimeInput } from "@/shared/utils/dateTimeInput";

interface EditDeadlineModalProps {
  assignment: Assignment;
  isReopen?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const EditDeadlineModal: React.FC<EditDeadlineModalProps> = ({
  assignment,
  isReopen = false,
  onClose,
  onSuccess,
}) => {
  useTranslation("mentor");
  const [deadline, setDeadline] = useState(() => {
    if (
      isReopen ||
      !assignment.deadline ||
      new Date(assignment.deadline) <= new Date()
    ) {
      const defaultDate = new Date();
      defaultDate.setDate(defaultDate.getDate() + 3);
      defaultDate.setHours(23, 59, 0, 0);
      const tzOffset = defaultDate.getTimezoneOffset() * 60000;
      return new Date(defaultDate.getTime() - tzOffset)
        .toISOString()
        .slice(0, 16);
    }
    return toDateTimeInput(assignment.deadline);
  });
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deadline || saving.current) return;

    const parsed = new Date(deadline);
    if (!Number.isFinite(parsed.getTime()) || parsed <= new Date()) {
      setFeedback({
        tone: "danger",
        text: mentorMessage("newDeadlineMustBeInTheFuture"),
      });
      return;
    }

    saving.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const utcDeadline = parsed.toISOString();
      if (isReopen) {
        await assignmentsApi.reopen(
          assignment.id,
          utcDeadline,
          assignment.updatedAt,
        );
      } else {
        await assignmentsApi.updateDeadline(
          assignment.id,
          utcDeadline,
          assignment.updatedAt,
        );
      }
      onSuccess();
    } catch (err) {
      setFeedback({ tone: "danger", text: normalizeApiError(err) });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-5 h-5 text-brand-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {isReopen
                ? mentorText("reopenAssignment2")
                : mentorText("updateDeadline")}
            </h3>
          </div>
          <button
            type="button"
            aria-label={mentorText("closeDeadlineDialog")}
            disabled={busy}
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          {feedback && (
            <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
              <MentorNotice message={feedback.text} />
            </Toast>
          )}

          <div>
            <p className="text-xs text-slate-600 mb-2">
              {isReopen
                ? mentorText("reopeningSubmissionsFor")
                : mentorText("extendingDeadlineFor")}
              <strong className="text-slate-900">{assignment.title}</strong>
            </p>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {mentorText("newDeadlineLocalTime")}{" "}
            </label>
            <input
              type="datetime-local"
              required
              disabled={busy}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full text-sm px-3 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
            />
            <p className="text-[11px] text-slate-400 mt-1">
              {mentorText(
                "theNewDeadlineMustBeInTheFutureItWillBeConverted",
              )}{" "}
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              disabled={busy}
            >
              {mentorText("cancel")}{" "}
            </Button>
            <Button type="submit" disabled={busy}>
              <Save className="w-4 h-4 mr-1" />
              {busy
                ? mentorText("processing")
                : isReopen
                  ? mentorText("reopenAssignment2")
                  : mentorText("saveDeadline")}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};
