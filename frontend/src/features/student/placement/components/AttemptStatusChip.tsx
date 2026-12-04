import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { PlacementHistoryRow } from "@/features/assessments/api/adaptivePlacementApi";
import {
  placementAttemptKind,
  type PlacementAttemptKind,
} from "../placementAttemptLabels";

const ATTEMPT_CHIP_TONE: Record<PlacementAttemptKind, string> = {
  level: "border-brand-200 bg-brand-50 text-brand-800",
  belowRange: "border-slate-200 bg-slate-50 text-slate-700",
  endedEarly: "border-slate-200 bg-slate-50 text-slate-700",
  timeExpired: "border-amber-200 bg-amber-50 text-amber-800",
  noLevel: "border-amber-200 bg-amber-50 text-amber-800",
};

/** One word on what came of an attempt: a level, or why there is none. */
export function AttemptStatusChip({
  row,
  className,
}: {
  row: PlacementHistoryRow;
  className?: string;
}) {
  const { t } = useTranslation();
  const kind = placementAttemptKind(row);
  const label =
    kind === "level"
      ? t("assessments:adaptive.levelLabel", { level: row.estimatedCefr })
      : kind === "belowRange"
        ? t("assessments:adaptive.notReachedShort", {
            level: row.notReachedLevel,
          })
        : kind === "endedEarly"
          ? t("assessments:adaptive.historyEndedEarly")
          : kind === "timeExpired"
            ? t("assessments:adaptive.historyTimeExpired")
            : t("assessments:adaptive.historyNoLevel");
  return (
    <span
      data-attempt-status={kind}
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        ATTEMPT_CHIP_TONE[kind],
        className,
      )}
    >
      {label}
    </span>
  );
}
