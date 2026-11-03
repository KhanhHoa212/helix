import { useId, useRef, useState } from "react";
import { Button, Field, Modal, fieldControlClassName } from "@/components/ui";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import type { Assignment } from "@/features/assignments/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { useTranslation } from "@/shared/i18n";
import { formatDateTime } from "@/shared/utils/date";
import {
  fromVietnamDateTimeInput,
  toVietnamDateTimeInput,
} from "@/shared/utils/vietnamTime";

export function ScheduleNotice({ assignment }: { assignment: Assignment }) {
  const { t } = useTranslation();
  if (assignment.scheduledPublishAt)
    return (
      <p className="mt-2 break-words text-xs text-brand-800">
        {t("mentor:scheduledFor", {
          time: formatDateTime(assignment.scheduledPublishAt),
        })}
      </p>
    );
  if (assignment.scheduleFailure)
    return (
      <p className="mt-2 text-xs text-[var(--red-700)]">
        {t("mentor:scheduleStopped")}
      </p>
    );
  return null;
}

export function AssignmentScheduleDialog({
  assignment,
  onClose,
  onChanged,
}: {
  assignment: Assignment;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const form = useId();
  const [time, setTime] = useState(
    assignment.scheduledPublishAt
      ? toVietnamDateTimeInput(assignment.scheduledPublishAt).slice(0, 16)
      : "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  async function save(cancel = false) {
    if (lock.current) return;
    const instant = cancel ? null : fromVietnamDateTimeInput(time);
    if (!cancel && !instant) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await assignmentsApi.schedule(
        assignment.id,
        instant,
        assignment.updatedAt,
      );
      onChanged();
      onClose();
    } catch (failure) {
      setError(getErrorMessage(normalizeApiError(failure)));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      title={t("mentor:schedulePublication")}
      description={assignment.title}
      size="sm"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t("common:actions.cancel")}
          </Button>
          {assignment.scheduledPublishAt && (
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => void save(true)}
            >
              {t("mentor:cancelSchedule")}
            </Button>
          )}
          <Button type="submit" form={form} disabled={busy || !time}>
            {t(busy ? "common:actions.working" : "mentor:saveSchedule")}
          </Button>
        </>
      }
    >
      <form
        id={form}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label={t("mentor:publishAtVietnam")} required>
          <input
            type="datetime-local"
            className={fieldControlClassName}
            required
            value={time}
            disabled={busy}
            max={toVietnamDateTimeInput(assignment.deadline).slice(0, 16)}
            onChange={(e) => setTime(e.target.value)}
          />
        </Field>
        <p className="text-sm leading-6 text-ink-muted">
          {t("mentor:scheduleHint")}
        </p>
        {assignment.scheduleFailure && (
          <p className="text-sm text-[var(--red-700)]">
            {t("mentor:scheduleStopped")}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-[var(--red-700)]">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
