import { Link } from "react-router-dom";
import {
  matchesSlot,
  slotTime,
  useTimetableConfiguration,
} from "@/features/sessions/api/timetableApi";
import { Button, fieldControlClassName } from "@/components/ui";

export default function TimetableSlotSelect({
  startTime,
  endTime,
  onChange,
  disabled = false,
}: {
  startTime: string;
  endTime: string;
  onChange: (start: string, end: string) => void;
  disabled?: boolean;
}) {
  const configuration = useTimetableConfiguration();
  const slots = configuration.data?.slots ?? [];
  const selected = slots.find((slot) => matchesSlot(slot, startTime, endTime));
  if (configuration.error)
    return (
      <div role="alert" className="text-sm text-danger">
        Slot configuration could not be loaded.{" "}
        <Button variant="outline" size="sm" onClick={configuration.reload}>
          Try again
        </Button>
      </div>
    );
  if (!configuration.loading && !slots.length)
    return (
      <p className="m-0 text-sm text-ink-muted">
        Configure school-wide slots in the{" "}
        <Link
          className="font-semibold text-brand-700 underline"
          to="/coordinator/sessions?configureSlots=true"
        >
          timetable
        </Link>{" "}
        before scheduling.
      </p>
    );
  return (
    <div className="grid min-w-0 gap-2">
      <select
        className={fieldControlClassName + " min-w-0"}
        aria-label="School time slot"
        value={selected?.number ?? ""}
        disabled={disabled || configuration.loading}
        onChange={(event) => {
          const slot = slots.find(
            (item) => item.number === Number(event.target.value),
          );
          if (slot) onChange(slotTime(slot.startTime), slotTime(slot.endTime));
        }}
      >
        <option value="">
          {configuration.loading ? "Loading slots…" : "Select school time slot"}
        </option>
        {slots.map((slot) => (
          <option key={slot.number} value={slot.number}>
            Slot {slot.number} · {slotTime(slot.startTime)}–
            {slotTime(slot.endTime)}
          </option>
        ))}
      </select>
      {!selected && startTime && endTime ? (
        <p className="m-0 text-xs text-ink-muted">
          Current schedule: {slotTime(startTime)}–{slotTime(endTime)}. Choose a
          configured slot to change this schedule.
        </p>
      ) : null}
    </div>
  );
}
