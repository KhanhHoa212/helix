import {
  MentorNotice,
  mentorMessage,
  mentorText,
} from "@/features/mentor/i18n";
import { useTranslation } from "@/shared/i18n";
import React, { useId, useRef, useState } from "react";
import { Clock, Save } from "lucide-react";
import {
  Button,
  Field,
  InlineNotice,
  Modal,
  fieldControlClassName,
} from "@/components/ui";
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
  const formId = useId();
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
    <Modal
      open
      size="sm"
      onClose={busy ? undefined : onClose}
      title={
        <span className="inline-flex items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
            <Clock size={16} aria-hidden="true" />
          </span>
          <span>
            {isReopen
              ? mentorText("reopenAssignment2")
              : mentorText("updateDeadline")}
          </span>
        </span>
      }
      description={
        <>
          {isReopen
            ? mentorText("reopeningSubmissionsFor")
            : mentorText("extendingDeadlineFor")}{" "}
          <strong className="font-semibold text-ink">{assignment.title}</strong>
        </>
      }
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={busy}
          >
            {mentorText("cancel")}
          </Button>
          <Button type="submit" form={formId} icon={Save} disabled={busy}>
            {busy
              ? mentorText("processing")
              : isReopen
                ? mentorText("reopenAssignment2")
                : mentorText("saveDeadline")}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="space-y-4">
        {feedback && (
          <InlineNotice
            tone={feedback.tone === "danger" ? "danger" : "info"}
            title={<MentorNotice message={feedback.text} />}
          />
        )}

        <Field
          label={mentorText("newDeadlineLocalTime")}
          required
          hint={mentorText("theNewDeadlineMustBeInTheFutureItWillBeConverted")}
        >
          <input
            type="datetime-local"
            required
            disabled={busy}
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className={fieldControlClassName}
          />
        </Field>
      </form>
    </Modal>
  );
};
