import { useState } from "react";
import { useTimetableConfiguration } from "@/features/sessions/api/timetableApi";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type {
  ClassAssistantDraft,
  ClassAssistantDraftEdit,
  DayOfWeekName,
} from "../types";
import { WEEK_DAYS, hhmm, withSeconds } from "../utils/draftFormat";
import { EditActions, inputClass } from "./draftCardParts";

/** Weekly schedule editor. Loads school time slots on demand while editing. */
export default function ScheduleEditor({
  draft,
  busy,
  onSave,
  onCancel,
}: {
  draft: ClassAssistantDraft;
  busy: boolean;
  onSave: (edit: ClassAssistantDraftEdit) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("classAssistant");
  const timetable = useTimetableConfiguration();
  const firstTimed = draft.slots.find((slot) => slot.start && slot.end);
  const [days, setDays] = useState<DayOfWeekName[]>(
    draft.slots.map((slot) => slot.day),
  );
  const [start, setStart] = useState(hhmm(firstTimed?.start));
  const [end, setEnd] = useState(hhmm(firstTimed?.end));

  const slots = timetable.data?.slots ?? [];
  const fixedSlots = Boolean(
    timetable.data && !timetable.data.isDefault && slots.length,
  );
  const selected = `${start}-${end}`;
  const timedPairs = new Set(
    draft.slots
      .filter((slot) => slot.start && slot.end)
      .map((slot) => `${hhmm(slot.start)}-${hhmm(slot.end)}`),
  );
  const mixedTimes = timedPairs.size > 1;
  const slotMatches =
    !fixedSlots ||
    slots.some(
      (slot) => `${hhmm(slot.startTime)}-${hhmm(slot.endTime)}` === selected,
    );
  const valid =
    days.length > 0 &&
    Boolean(start) &&
    Boolean(end) &&
    end > start &&
    slotMatches;

  const save = () => {
    const next = WEEK_DAYS.filter((day) => days.includes(day)).map((day) => ({
      day,
      start: withSeconds(start),
      end: withSeconds(end),
    }));
    const unchanged =
      next.length === draft.slots.length &&
      next.every((slot) => {
        const old = draft.slots.find((item) => item.day === slot.day);
        return (
          old !== undefined &&
          Boolean(old.start) &&
          Boolean(old.end) &&
          hhmm(old.start) === hhmm(slot.start) &&
          hhmm(old.end) === hhmm(slot.end)
        );
      });
    if (unchanged) onCancel();
    else onSave({ slots: next });
  };

  const toggle = (day: DayOfWeekName) =>
    setDays((current) =>
      current.includes(day)
        ? current.filter((item) => item !== day)
        : [...current, day],
    );

  return (
    <div className="space-y-3">
      <div
        role="group"
        aria-label={t("schedule.days")}
        className="flex flex-wrap gap-1.5"
      >
        {WEEK_DAYS.map((day) => (
          <button
            key={day}
            type="button"
            aria-pressed={days.includes(day)}
            onClick={() => toggle(day)}
            className={cn(
              "h-8 min-w-9 rounded-lg border px-2 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600",
              days.includes(day)
                ? "border-brand-600 bg-brand-600 text-white"
                : "border-line bg-surface text-ink-muted hover:bg-surface-hover hover:text-ink",
            )}
          >
            {t(`days.short.${day}`)}
          </button>
        ))}
      </div>
      {timetable.loading ? (
        <p className="text-xs text-ink-muted" role="status">
          {t("schedule.loadingSlots")}
        </p>
      ) : fixedSlots ? (
        <select
          aria-label={t("schedule.slot")}
          value={
            slots.some(
              (slot) =>
                `${hhmm(slot.startTime)}-${hhmm(slot.endTime)}` === selected,
            )
              ? selected
              : ""
          }
          onChange={(event) => {
            const [from, to] = event.target.value.split("-");
            setStart(from ?? "");
            setEnd(to ?? "");
          }}
          className={inputClass}
        >
          <option value="">{t("schedule.chooseSlot")}</option>
          {slots.map((slot) => (
            <option
              key={slot.number}
              value={`${hhmm(slot.startTime)}-${hhmm(slot.endTime)}`}
            >
              {hhmm(slot.startTime)}–{hhmm(slot.endTime)}
            </option>
          ))}
        </select>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-ink-muted">
            {t("schedule.start")}
            <input
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </label>
          <label className="text-xs text-ink-muted">
            {t("schedule.end")}
            <input
              type="time"
              value={end}
              onChange={(event) => setEnd(event.target.value)}
              className={cn(inputClass, "mt-1")}
            />
          </label>
        </div>
      )}
      {mixedTimes ? (
        <p className="m-0 text-xs text-ink-muted">{t("schedule.mixedTimes")}</p>
      ) : null}
      <EditActions
        busy={busy}
        canSave={valid}
        onCancel={onCancel}
        onSave={save}
      />
    </div>
  );
}
