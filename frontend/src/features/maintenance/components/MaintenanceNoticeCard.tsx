import { CalendarClock, Wrench, X } from "lucide-react";

import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import {
  formatMaintenanceMoment,
  formatMaintenanceRange,
  formatRelativeText,
} from "../formatMaintenanceWindow";
import { vietnamWindowParts } from "../vietnamTime";

interface MaintenanceNoticeCardProps {
  state: "dismissible" | "pinned";
  started: boolean;
  startsAt: string;
  endsAt: string;
  nowMs: number;
  onDismiss?: () => void;
  className?: string;
}

/** Card content and styling only; the caller decides where it sits. */
export default function MaintenanceNoticeCard({
  state,
  started,
  startsAt,
  endsAt,
  nowMs,
  onDismiss,
  className,
}: MaintenanceNoticeCardProps) {
  const { t } = useTranslation("common");
  const Icon = started ? Wrench : CalendarClock;
  const time = formatRelativeText(
    t,
    (started ? Date.parse(endsAt) : Date.parse(startsAt)) - nowMs,
  );

  return (
    <div
      className={cn(
        "flex gap-3 rounded-2xl bg-surface p-4 text-ink shadow-xl ring-1 ring-line",
        className,
      )}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <p className="m-0 text-sm font-semibold text-ink">
            {started
              ? t("maintenanceNotice.titleDuring")
              : t("maintenanceNotice.titleBefore")}
          </p>
          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700">
            {started
              ? t("maintenanceNotice.chipDuring", { time })
              : t("maintenanceNotice.chipBefore", { time })}
          </span>
        </div>
        <p className="m-0 mt-1 text-sm text-ink">
          {started
            ? t("maintenanceNotice.untilEnd", {
                end: formatMaintenanceMoment(t, endsAt),
              })
            : formatMaintenanceRange(t, vietnamWindowParts(startsAt, endsAt))}
          <span className="ml-1.5 text-xs text-ink-subtle">
            {t("maintenanceNotice.vietnamTime")}
          </span>
        </p>
        <p className="m-0 mt-1 text-xs text-ink-muted">
          {started
            ? t("maintenanceNotice.hintDuring")
            : t("maintenanceNotice.hintBefore")}
        </p>
      </div>
      {state === "dismissible" && onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("maintenanceNotice.close")}
          className="-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
