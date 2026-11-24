import { useTranslation } from "@/shared/i18n";
import { Link } from "react-router-dom";
import { useOptionalAuth } from "@/features/auth/AuthContext";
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
  const { t } = useTranslation();
  const auth = useOptionalAuth();
  const role = auth?.role ?? null;
  const isCoordinator = role !== "Admin";
  const configuration = useTimetableConfiguration();
  const slots = configuration.data?.slots ?? [];
  const selected = slots.find((slot) => matchesSlot(slot, startTime, endTime));
  if (configuration.error)
    return (
      <div role="alert" className="text-sm text-danger">
        {t("academic:classSchedule.slotConfigError")}{" "}
        <Button variant="outline" size="sm" onClick={configuration.reload}>
          {t("academic:actions.retry")}
        </Button>
      </div>
    );
  if (!configuration.loading && !slots.length) {
    if (!isCoordinator) {
      return (
        <p className="m-0 text-sm text-ink-muted">
          {t("academic:classSchedule.contactCoordinatorToConfigureSlots", {
            defaultValue:
              "No school-wide time slots configured. Please contact an Academic Coordinator to configure the timetable before scheduling.",
          })}
        </p>
      );
    }
    return (
      <p className="m-0 text-sm text-ink-muted">
        {t("academic:classSchedule.configureSchool")}{" "}
        <Link
          className="font-semibold text-brand-700 underline"
          to="/coordinator/sessions?configureSlots=true"
        >
          {t("academic:classSchedule.timetable")}
        </Link>{" "}
        {t("academic:classSchedule.beforeScheduling")}
      </p>
    );
  }
  return (
    <div className="grid min-w-0 gap-2">
      <select
        className={fieldControlClassName + " min-w-0"}
        aria-label={t("academic:classSessions.schoolSlot")}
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
          {configuration.loading
            ? t("academic:classSchedule.loadingSlots")
            : t("academic:classSchedule.selectSchoolSlot")}
        </option>
        {slots.map((slot) => (
          <option key={slot.number} value={slot.number}>
            {t("academic:classSchedule.slotOption", {
              number: slot.number,
              start: slotTime(slot.startTime),
              end: slotTime(slot.endTime),
            })}
          </option>
        ))}
      </select>
      {!selected && startTime && endTime ? (
        <p className="m-0 text-xs text-ink-muted">
          {t("academic:classSchedule.currentSchedule", {
            start: slotTime(startTime),
            end: slotTime(endTime),
          })}
        </p>
      ) : null}
    </div>
  );
}
