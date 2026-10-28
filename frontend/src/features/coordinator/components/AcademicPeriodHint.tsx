import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import type { AcademicTimeProgress } from "@/features/coordinator/types";

const getLabels = (): Record<AcademicTimeProgress, string> => ({
  NotScheduled: translate("academic:period.NotScheduled"),
  BeforeStart: translate("academic:period.BeforeStart"),
  WithinPeriod: translate("academic:period.WithinPeriod"),
  PeriodEnded: translate("academic:period.PeriodEnded"),
});

/** Secondary calendar context; never replaces the business status or server capabilities. */
export default function AcademicPeriodHint({
  progress,
  status,
}: {
  progress?: AcademicTimeProgress;
  status: string;
}) {
  const { t } = useTranslation();
  const labels = getLabels();
  if (!progress || status === "Archived" || status === "Completed") return null;
  return (
    <span
      className="text-xs font-normal text-ink-muted"
      title={t("academic:period.context")}
    >
      {status === "Draft"
        ? t("academic:period.preparation", {
            progress:
              progress === "PeriodEnded"
                ? t("academic:period.passed")
                : labels[progress],
          })
        : labels[progress]}
    </span>
  );
}
