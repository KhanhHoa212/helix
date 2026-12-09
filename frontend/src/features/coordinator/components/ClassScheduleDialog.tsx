import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { useTranslation } from "@/shared/i18n";
import { classWeekdayLabel } from "@/features/coordinator/utils/classMessages";
import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Plus, Trash2 } from "lucide-react";
import { Button, Field, InlineNotice, Modal } from "@/components/ui";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import type {
  ClassScheduleSlot,
  RecurringScheduleInput,
  RebuildSessionsResult,
} from "@/features/coordinator/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { dayjs, formatDate } from "@/shared/utils/date";
import TimetableSlotSelect from "@/features/sessions/components/TimetableSlotSelect";
import {
  matchesSlot,
  useTimetableConfiguration,
} from "@/features/sessions/api/timetableApi";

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
      : [{ dayOfWeek: "Monday", startTime: "", endTime: "" }],
    meetingLink: "",
    notes: "",
  };
}

interface ClassScheduleDialogProps {
  open: boolean;
  mode?: "schedule" | "generate" | "rebuild";
  classId: number;
  className: string;
  expectedClassUpdatedAt: string;
  programStartDate?: string | null;
  programEndDate?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  scheduleSlots?: ClassScheduleSlot[] | null;
  onClose: () => void;
  onSaveSchedule?: (input: {
    startDate: string;
    endDate: string;
    slots: ClassScheduleSlot[];
  }) => void | Promise<void>;
  onGenerated: (sessionsCount: number) => void | Promise<void>;
  onRebuilt?: (result: RebuildSessionsResult) => void | Promise<void>;
}

export default function ClassScheduleDialog({
  open,
  mode = "generate",
  classId,
  className,
  expectedClassUpdatedAt,
  programStartDate,
  programEndDate,
  startDate,
  endDate,
  scheduleSlots,
  onClose,
  onSaveSchedule,
  onGenerated,
  onRebuilt,
}: ClassScheduleDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const schoolConfiguration = useTimetableConfiguration();
  const [form, setForm] = useState(() => ({
    ...initialForm(startDate, endDate, scheduleSlots),
    ...(mode === "generate" && !scheduleSlots?.length ? { slots: [] } : {}),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AcademicError>(null);
  const submitting = useRef(false);
  const [reviewedVersion] = useState(expectedClassUpdatedAt);
  const setupChanged =
    mode !== "schedule" && reviewedVersion !== expectedClassUpdatedAt;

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
        { dayOfWeek: "Monday", startTime: "", endTime: "" },
      ],
    }));
  const removeSlot = (index: number) =>
    setForm((current) => ({
      ...current,
      slots: current.slots.filter((_, slotIndex) => slotIndex !== index),
    }));

  const hasOverlappingSlots = form.slots.some((slot, index) =>
    form.slots.some(
      (other, otherIndex) =>
        otherIndex > index &&
        slot.dayOfWeek === other.dayOfWeek &&
        slot.startTime < other.endTime &&
        slot.endTime > other.startTime,
    ),
  );
  const slotsValid =
    form.slots.length > 0 &&
    form.slots.every(
      (slot) =>
        slot.dayOfWeek &&
        slot.startTime &&
        slot.endTime &&
        slot.endTime > slot.startTime &&
        Boolean(
          schoolConfiguration.data?.slots.some((item) =>
            matchesSlot(item, slot.startTime, slot.endTime),
          ),
        ),
    ) &&
    !hasOverlappingSlots;
  const dateRangeValid =
    Boolean(form.startDate && form.endDate) &&
    form.endDate >= form.startDate &&
    Boolean(programStartDate && programEndDate) &&
    form.startDate >= (programStartDate || "") &&
    form.endDate <= (programEndDate || "");
  const preview = buildSchedulePreview(
    form.startDate,
    form.endDate,
    slotsValid ? form.slots : [],
  );

  const proposedInput = {
    schedule: {
      startDate: form.startDate,
      endDate: form.endDate,
      slots: form.slots,
    },
    meetingLink: form.meetingLink || null,
    notes: form.notes || null,
  };
  const planKey = JSON.stringify(proposedInput);
  const serverPreview = useApiResource(
    (signal) =>
      classesApi.previewScheduleChange(classId, proposedInput, { signal }),
    [classId, planKey, expectedClassUpdatedAt],
    {
      queryKey: [
        "coordinator",
        "classes",
        "schedule-preview",
        classId,
        planKey,
        expectedClassUpdatedAt,
      ],
      enabled:
        open &&
        mode === "rebuild" &&
        dateRangeValid &&
        slotsValid &&
        preview.count > 0,
    },
  );
  const rebuildReady =
    mode !== "rebuild" ||
    Boolean(
      serverPreview.data?.canRebuild &&
        !serverPreview.loading &&
        !serverPreview.refreshing &&
        !serverPreview.error &&
        serverPreview.data.expectedClassUpdatedAt === reviewedVersion,
    );

  const submit = async () => {
    if (
      submitting.current ||
      setupChanged ||
      !rebuildReady ||
      !dateRangeValid ||
      !slotsValid ||
      preview.count === 0
    )
      return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (mode === "rebuild") {
        if (!serverPreview.data || !onRebuilt) return;
        const result = await classesApi.rebuildSessions(classId, {
          ...proposedInput,
          expectedClassUpdatedAt: serverPreview.data.expectedClassUpdatedAt,
          expectedSessionsVersion: serverPreview.data.expectedSessionsVersion,
        });
        await onRebuilt(result);
        return;
      }
      if (mode === "schedule") {
        if (!onSaveSchedule) return;
        await onSaveSchedule({
          startDate: form.startDate,
          endDate: form.endDate,
          slots: form.slots,
        });
        return;
      }

      const input: RecurringScheduleInput = {
        expectedClassUpdatedAt: reviewedVersion,
        meetingLink: form.meetingLink || null,
        notes: form.notes || null,
      };
      const generated = await classesApi.generateSessions(classId, input);
      await onGenerated(generated.length);
    } catch (caught) {
      const failure = normalizeApiError(caught);
      setError(failure);
      if (failure.status === 409)
        void invalidateAcademicOperations(queryClient);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="lg"
      title={
        mode === "rebuild"
          ? t("academic:classSettings.replace")
          : mode === "schedule"
            ? t("academic:classSchedule.configureTitle")
            : t("academic:classSchedule.generateTitle")
      }
      description={
        mode === "rebuild"
          ? t("academic:classSchedule.replaceIntro")
          : mode === "schedule"
            ? t("academic:classSchedule.configureIntro", { name: className })
            : t("academic:classSchedule.generateIntro", { name: className })
      }
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {mode === "rebuild"
              ? t("academic:classSchedule.keep")
              : t("academic:actions.cancel")}
          </Button>
          <Button
            disabled={
              busy ||
              setupChanged ||
              !rebuildReady ||
              !dateRangeValid ||
              !slotsValid ||
              preview.count === 0
            }
            onClick={submit}
          >
            {mode === "rebuild"
              ? busy
                ? t("academic:classSchedule.replacing")
                : t("academic:classSchedule.replace")
              : busy
                ? mode === "schedule"
                  ? t("academic:actions.saving")
                  : t("academic:classSchedule.generating")
                : mode === "schedule"
                  ? t("academic:classSchedule.save")
                  : t("academic:classSessions.generate")}
          </Button>
        </>
      }
    >
      {error ? (
        <InlineNotice
          tone="danger"
          title={
            mode === "schedule"
              ? t("academic:classSchedule.saveError")
              : mode === "rebuild"
                ? t("academic:classSchedule.replaceError")
                : t("academic:classSchedule.generateError")
          }
        >
          {formatAcademicMessage(error)}
        </InlineNotice>
      ) : null}
      {setupChanged && (
        <InlineNotice
          tone="danger"
          title={t("academic:classSchedule.setupChanged")}
        >
          {t("academic:classSchedule.setupChangedHint")}
        </InlineNotice>
      )}
      {mode === "rebuild" && (
        <div className="mb-4 space-y-3" aria-live="polite">
          {dateRangeValid &&
            slotsValid &&
            preview.count > 0 &&
            (serverPreview.loading || serverPreview.refreshing) && (
              <p role="status" className="text-sm text-ink-muted">
                {t("academic:classSchedule.checking")}
              </p>
            )}
          {serverPreview.error && (
            <InlineNotice
              tone="danger"
              title={t("academic:classSchedule.previewUnavailable")}
            >
              <p>{serverPreview.error.message}</p>
              <Button
                variant="secondary"
                size="sm"
                onClick={serverPreview.reload}
              >
                {t("academic:classSchedule.retryPreview")}
              </Button>
            </InlineNotice>
          )}
          {serverPreview.data && !serverPreview.error && (
            <>
              {serverPreview.data.preservesSessionIds ? (
                <InlineNotice
                  tone="info"
                  title={t("academic:classSchedule.unchangedDates")}
                >
                  {t("academic:classSchedule.unchangedHint")}
                </InlineNotice>
              ) : (
                <InlineNotice
                  tone="warning"
                  title={t("academic:classSchedule.impact")}
                >
                  {t("academic:classSchedule.impactHint", {
                    deleted: serverPreview.data.replacedSessionsCount,
                    created: serverPreview.data.plannedSessionsCount,
                  })}
                </InlineNotice>
              )}
              {serverPreview.data.blockedReason && (
                <InlineNotice
                  tone="danger"
                  title={t("academic:classSchedule.blocked")}
                >
                  {serverPreview.data.blockedReason}
                </InlineNotice>
              )}
              {serverPreview.data.hasChanges === false && (
                <p className="text-sm text-ink-muted">
                  {t("academic:classSchedule.matches")}
                </p>
              )}
            </>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-[19px] max-md:grid-cols-1">
        <Field label={t("academic:fields.start")} required>
          <input
            type="date"
            disabled={mode === "generate" || busy}
            value={form.startDate}
            min={programStartDate || undefined}
            max={programEndDate || undefined}
            onChange={(event) =>
              setForm({ ...form, startDate: event.target.value })
            }
          />
        </Field>
        <Field
          label={t("academic:fields.end")}
          required
          error={
            form.startDate && form.endDate && !dateRangeValid
              ? t("academic:classSchedule.dateHint")
              : ""
          }
        >
          <input
            type="date"
            disabled={mode === "generate" || busy}
            value={form.endDate}
            min={form.startDate || programStartDate || undefined}
            max={programEndDate || undefined}
            onChange={(event) =>
              setForm({ ...form, endDate: event.target.value })
            }
          />
        </Field>
        <div className="col-span-2 max-md:col-span-1">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h3 className="m-0 text-sm font-bold text-ink">
                {mode !== "generate"
                  ? t("academic:classSchedule.weeklySlots")
                  : t("academic:classSchedule.savedWeekly")}
              </h3>
              <p className="mb-0 mt-1 text-xs text-ink-muted">
                {mode !== "generate"
                  ? t("academic:classSchedule.slotHint")
                  : t("academic:classSchedule.readOnlyHint")}
              </p>
            </div>
            {mode !== "generate" && (
              <Button
                variant="secondary"
                size="sm"
                icon={Plus}
                disabled={busy}
                onClick={addSlot}
              >
                {t("academic:classSchedule.addSlot")}
              </Button>
            )}
          </div>
          <div className="grid gap-3">
            {form.slots.map((slot, index) => (
              <div
                className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)_auto] items-end gap-3 rounded-xl border border-line p-3 max-sm:grid-cols-1"
                key={index}
              >
                <Field label={t("academic:classSchedule.day")} required>
                  <select
                    disabled={mode === "generate" || busy}
                    value={slot.dayOfWeek}
                    onChange={(event) =>
                      updateSlot(index, "dayOfWeek", event.target.value)
                    }
                  >
                    {days.map((day) => (
                      <option key={day} value={day}>
                        {classWeekdayLabel(day)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t("academic:classSessions.schoolSlot")} required>
                  {mode === "generate" ? (
                    <p className="m-0 py-3 text-sm tabular-nums">
                      {slot.startTime}–{slot.endTime}
                    </p>
                  ) : (
                    <TimetableSlotSelect
                      disabled={busy}
                      startTime={slot.startTime}
                      endTime={slot.endTime}
                      onChange={(startTime, endTime) =>
                        setForm((current) => ({
                          ...current,
                          slots: current.slots.map((item, i) =>
                            i === index
                              ? { ...item, startTime, endTime }
                              : item,
                          ),
                        }))
                      }
                    />
                  )}
                </Field>
                {mode !== "generate" && (
                  <Button
                    className="max-sm:justify-self-start"
                    variant="ghost"
                    size="sm"
                    icon={Trash2}
                    disabled={busy || form.slots.length === 1}
                    onClick={() => removeSlot(index)}
                  >
                    {t("academic:classSchedule.remove")}
                  </Button>
                )}
              </div>
            ))}
          </div>
          {mode === "generate" &&
          !slotsValid &&
          !schoolConfiguration.loading ? (
            <InlineNotice
              tone="warning"
              title={t("academic:classSchedule.reviewSlots")}
            >
              {t("academic:classSchedule.schoolMismatch")}
            </InlineNotice>
          ) : null}
          {hasOverlappingSlots ? (
            <p className="mb-0 mt-2 text-xs font-medium text-red-600">
              {t("academic:classSchedule.overlap")}
            </p>
          ) : null}
        </div>
        {mode !== "schedule" ? (
          <>
            <Field label={t("academic:classSchedule.meetingLink")}>
              <input
                type="url"
                disabled={busy}
                maxLength={500}
                value={form.meetingLink}
                onChange={(event) =>
                  setForm({ ...form, meetingLink: event.target.value })
                }
              />
            </Field>
            <Field label={t("academic:classSessions.notes")}>
              <textarea
                disabled={busy}
                value={form.notes}
                onChange={(event) =>
                  setForm({ ...form, notes: event.target.value })
                }
              />
            </Field>
          </>
        ) : null}
        {dateRangeValid && slotsValid ? (
          <div className="col-span-2 rounded-xl border border-brand-200 bg-brand-50/60 p-4 max-md:col-span-1">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-brand-200/70 bg-surface text-brand-700">
                <CalendarDays size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 className="m-0 text-sm font-extrabold text-ink">
                  {mode === "schedule"
                    ? t("academic:classSchedule.preview")
                    : t("academic:classSchedule.generationPreview")}
                </h3>
                {preview.count ? (
                  <>
                    <p className="mb-0 mt-1 text-sm text-ink-muted">
                      {t("academic:classSchedule.occurrences", {
                        count: preview.count,
                      })}
                      {mode === "generate"
                        ? t("academic:classSchedule.keptCancelled")
                        : mode === "rebuild"
                          ? t("academic:classSchedule.changeTogether")
                          : t("academic:classSchedule.savingNoSessions")}
                    </p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {preview.firstSessions.map((session, index) => (
                        <div
                          className="rounded-lg border border-line/70 bg-surface px-3 py-2 text-xs text-ink-muted"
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
                        {t("academic:classSchedule.showing", {
                          count: preview.firstSessions.length,
                        })}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="mb-0 mt-1 text-sm text-amber-800">
                    {t("academic:classSchedule.noDates")}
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
