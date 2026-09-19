import { useEffect, useState } from "react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import type { RecurringScheduleInput } from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";

const days = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

interface ScheduleForm {
  startDate: string;
  endDate: string;
  daysOfWeek: string[];
  startTime: string;
  endTime: string;
  meetingLink: string;
  notes: string;
}

function initialForm(startDate?: string | null, endDate?: string | null): ScheduleForm {
  return {
    startDate: startDate || "",
    endDate: endDate || "",
    daysOfWeek: ["Monday"],
    startTime: "19:00",
    endTime: "20:00",
    meetingLink: "",
    notes: "",
  };
}

interface ClassScheduleDialogProps {
  open: boolean;
  classId: number;
  className: string;
  startDate?: string | null;
  endDate?: string | null;
  onClose: () => void;
  onGenerated: (sessionsCount: number) => void | Promise<void>;
}

export default function ClassScheduleDialog({
  open,
  classId,
  className,
  startDate,
  endDate,
  onClose,
  onGenerated,
}: ClassScheduleDialogProps) {
  const [form, setForm] = useState(() => initialForm(startDate, endDate));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setForm(initialForm(startDate, endDate));
    setError("");
  }, [classId, endDate, open, startDate]);

  const toggleDay = (day: string) =>
    setForm((current) => ({
      ...current,
      daysOfWeek: current.daysOfWeek.includes(day)
        ? current.daysOfWeek.filter((value) => value !== day)
        : [...current.daysOfWeek, day],
    }));

  const generate = async () => {
    if (
      busy ||
      !form.startDate ||
      !form.endDate ||
      !form.daysOfWeek.length
    )
      return;
    setBusy(true);
    setError("");
    try {
      const input: RecurringScheduleInput = {
        ...form,
        meetingLink: form.meetingLink || null,
        notes: form.notes || null,
      };
      const generated = await classesApi.generateSessions(classId, input);
      await onGenerated(generated.length);
    } catch (caught) {
      setError(normalizeApiError(caught).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="lg"
      title="Configure recurring class schedule"
      description={`Generate concrete sessions for ${className}. Existing scheduling rules are validated by the server.`}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              busy ||
              !form.startDate ||
              !form.endDate ||
              !form.daysOfWeek.length
            }
            onClick={generate}
          >
            {busy ? "Generating…" : "Generate sessions"}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice tone="danger" title="Sessions could not be generated">
          {error}
        </InlineNotice>
      ) : null}
      <div className="mb-5 grid grid-cols-7 gap-2 max-sm:grid-cols-4">
        {days.map((day) => (
          <button
            type="button"
            key={day}
            className={`min-h-10 rounded border px-2 text-xs font-bold ${form.daysOfWeek.includes(day) ? "border-brand-700 bg-brand-700 text-white" : "border-line bg-white text-ink-muted hover:bg-brand-50"}`}
            aria-pressed={form.daysOfWeek.includes(day)}
            onClick={() => toggleDay(day)}
          >
            {day.slice(0, 3)}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
        <Field label="Start date" required>
          <input
            type="date"
            value={form.startDate}
            onChange={(event) =>
              setForm({ ...form, startDate: event.target.value })
            }
          />
        </Field>
        <Field label="End date" required>
          <input
            type="date"
            value={form.endDate}
            onChange={(event) =>
              setForm({ ...form, endDate: event.target.value })
            }
          />
        </Field>
        <Field label="Start time" required>
          <input
            type="time"
            value={form.startTime}
            onChange={(event) =>
              setForm({ ...form, startTime: event.target.value })
            }
          />
        </Field>
        <Field label="End time" required>
          <input
            type="time"
            value={form.endTime}
            onChange={(event) =>
              setForm({ ...form, endTime: event.target.value })
            }
          />
        </Field>
        <Field label="Meeting link">
          <input
            type="url"
            value={form.meetingLink}
            onChange={(event) =>
              setForm({ ...form, meetingLink: event.target.value })
            }
          />
        </Field>
        <Field label="Notes">
          <textarea
            value={form.notes}
            onChange={(event) =>
              setForm({ ...form, notes: event.target.value })
            }
          />
        </Field>
      </div>
    </Modal>
  );
}
