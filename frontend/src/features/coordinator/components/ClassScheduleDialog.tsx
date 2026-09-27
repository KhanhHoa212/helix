import { useState } from "react";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import type {
  ClassScheduleSlot,
  RecurringScheduleInput,
} from "@/features/coordinator/types";
import { normalizeApiError } from "@/shared/api/apiError";
import { dayjs, formatDate } from "@/shared/utils/date";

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
  slots: ClassScheduleSlot[];
  meetingLink: string;
  notes: string;
}

interface PlannedSession {
  date: string;
  startTime: string;
  endTime: string;
}

function buildSchedulePreview(
  startDate: string,
  endDate: string,
  slots: ClassScheduleSlot[],
): { count: number; firstSessions: PlannedSession[] } {
  const start = dayjs(startDate);
  const end = dayjs(endDate);
  if (!startDate || !endDate || !start.isValid() || !end.isValid()) {
    return { count: 0, firstSessions: [] };
  }

  const daySpan = end.startOf("day").diff(start.startOf("day"), "day");
  if (daySpan < 0) return { count: 0, firstSessions: [] };

  let count = 0;
  const firstSessions: PlannedSession[] = [];
  slots.forEach((slot) => {
    const targetDay = days.indexOf(slot.dayOfWeek);
    if (targetDay < 0) return;

    const firstOffset = (targetDay - start.day() + 7) % 7;
    if (firstOffset > daySpan) return;

    count += Math.floor((daySpan - firstOffset) / 7) + 1;
  });

  let occurrence = start.startOf("day");
  while (
    occurrence.valueOf() <= end.startOf("day").valueOf() &&
    firstSessions.length < 4
  ) {
    slots
      .filter((slot) => days.indexOf(slot.dayOfWeek) === occurrence.day())
      .sort((left, right) => left.startTime.localeCompare(right.startTime))
      .forEach((slot) => {
        if (firstSessions.length >= 4) return;
        firstSessions.push({
          date: occurrence.format("YYYY-MM-DD"),
          startTime: slot.startTime,
          endTime: slot.endTime,
        });
      });
    occurrence = occurrence.add(1, "day");
  }

  return {
    count,
    firstSessions,
  };
}

function initialForm(
  startDate?: string | null,
  endDate?: string | null,
  scheduleSlots?: ClassScheduleSlot[] | null,
): ScheduleForm {
  return {
    startDate: startDate || "",
    endDate: endDate || "",
    slots: scheduleSlots?.length
      ? scheduleSlots.map((slot) => ({
          ...slot,
          startTime: slot.startTime.slice(0, 5),
          endTime: slot.endTime.slice(0, 5),
        }))
      : [{ dayOfWeek: "Monday", startTime: "19:00", endTime: "20:00" }],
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
  scheduleSlots?: ClassScheduleSlot[] | null;
  onClose: () => void;
  onGenerated: (sessionsCount: number) => void | Promise<void>;
}

export default function ClassScheduleDialog({
  open,
  classId,
  className,
  startDate,
  endDate,
  scheduleSlots,
  onClose,
  onGenerated,
}: ClassScheduleDialogProps) {
  const [form, setForm] = useState(() =>
    initialForm(startDate, endDate, scheduleSlots),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const updateSlot = (
    index: number,
    field: keyof ClassScheduleSlot,
    value: string,
  ) =>
    setForm((current) => ({
      ...current,
      slots: current.slots.map((slot, slotIndex) =>
        slotIndex === index ? { ...slot, [field]: value } : slot,
      ),
    }));
  const addSlot = () =>
    setForm((current) => ({
      ...current,
      slots: [
        ...current.slots,
        { dayOfWeek: "Monday", startTime: "19:00", endTime: "20:00" },
      ],
    }));
  const removeSlot = (index: number) =>
    setForm((current) => ({
      ...current,
      slots: current.slots.filter((_, slotIndex) => slotIndex !== index),
    }));

  const slotsValid =
    form.slots.length > 0 &&
    form.slots.every(
      (slot) =>
        slot.dayOfWeek &&
        slot.startTime &&
        slot.endTime &&
        slot.endTime > slot.startTime,
    );
  const dateRangeValid =
    Boolean(form.startDate && form.endDate) && form.endDate >= form.startDate;
  const preview = buildSchedulePreview(
    form.startDate,
    form.endDate,
    slotsValid ? form.slots : [],
  );

  const generate = async () => {
    if (busy || !dateRangeValid || !slotsValid || preview.count === 0) return;
    setBusy(true);
    setError("");
    try {
      const input: RecurringScheduleInput = {
        ...form,
        daysOfWeek: [...new Set(form.slots.map((slot) => slot.dayOfWeek))],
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
      title="Generate sessions from recurring schedule"
      description={`Review the generation plan for ${className}, then create dated sessions. Existing sessions are not replaced and overlaps are rejected by the server.`}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={
              busy || !dateRangeValid || !slotsValid || preview.count === 0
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
        <Field
          label="End date"
          required
          error={
            form.startDate && form.endDate && !dateRangeValid
              ? "Must be on or after the start date"
              : ""
          }
        >
          <input
            type="date"
            value={form.endDate}
            onChange={(event) =>
              setForm({ ...form, endDate: event.target.value })
            }
          />
        </Field>
        <div className="col-span-2 max-md:col-span-1">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-bold text-ink">
                Generation slots
              </h3>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
                Each day can use a different time. For a class with an existing
                schedule, changes here apply to this generation run only.
              </p>
            </div>
            <Button variant="secondary" size="sm" icon={Plus} onClick={addSlot}>
              Add slot
            </Button>
          </div>
          <div className="grid gap-3">
            {form.slots.map((slot, index) => (
              <div
                className="grid grid-cols-[minmax(140px,1fr)_minmax(110px,0.7fr)_minmax(110px,0.7fr)_auto] items-end gap-3 rounded-md bg-surface-muted p-3 max-sm:grid-cols-2"
                key={index}
              >
                <Field label="Day" required>
                  <select
                    value={slot.dayOfWeek}
                    onChange={(event) =>
                      updateSlot(index, "dayOfWeek", event.target.value)
                    }
                  >
                    {days.map((day) => (
                      <option key={day} value={day}>
                        {day}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Start" required>
                  <input
                    type="time"
                    value={slot.startTime}
                    onChange={(event) =>
                      updateSlot(index, "startTime", event.target.value)
                    }
                  />
                </Field>
                <Field
                  label="End"
                  required
                  error={
                    slot.endTime &&
                    slot.startTime &&
                    slot.endTime <= slot.startTime
                      ? "Must be after start"
                      : ""
                  }
                >
                  <input
                    type="time"
                    value={slot.endTime}
                    onChange={(event) =>
                      updateSlot(index, "endTime", event.target.value)
                    }
                  />
                </Field>
                <Button
                  className="max-sm:justify-self-start"
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  disabled={form.slots.length === 1}
                  onClick={() => removeSlot(index)}
                >
                  Remove
                </Button>
              </div>
            ))}
          </div>
        </div>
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
        {dateRangeValid && slotsValid ? (
          <div className="col-span-2 rounded-md border border-brand-200 bg-brand-50/60 p-4 max-md:col-span-1">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-md bg-white text-brand-700 shadow-sm">
                <CalendarDays size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="m-0 text-sm font-extrabold text-ink">
                  Generation preview
                </h3>
                {preview.count ? (
                  <>
                    <p className="mb-0 mt-1 text-sm text-ink-muted">
                      <strong className="text-ink">{preview.count}</strong> new
                      session{preview.count === 1 ? "" : "s"} will be created.
                      Existing sessions remain unchanged.
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {preview.firstSessions.map((session, index) => (
                        <div
                          className="rounded-sm bg-white px-3 py-2 text-xs text-ink-muted"
                          key={`${session.date}-${session.startTime}-${session.endTime}-${index}`}
                        >
                          <strong className="text-ink">
                            {formatDate(session.date, "ddd, DD MMM")}
                          </strong>{" "}
                          · {session.startTime.slice(0, 5)}–
                          {session.endTime.slice(0, 5)}
                        </div>
                      ))}
                    </div>
                    {preview.count > preview.firstSessions.length ? (
                      <p className="mb-0 mt-2 text-xs text-ink-subtle">
                        Showing the first {preview.firstSessions.length} planned
                        sessions.
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mb-0 mt-1 text-sm text-amber-800">
                    No selected weekday occurs in this date range.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
