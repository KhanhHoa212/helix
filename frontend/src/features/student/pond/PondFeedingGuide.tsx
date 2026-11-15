import { useTranslation } from "@/shared/i18n";
import { POND_RULES } from "./pondCatalog";
import type { PondDolphin } from "./pondTypes";

/** How food and daily upkeep work: the same simple rules for every species. */
export function PondFeedingGuide({ dolphin }: { dolphin?: PondDolphin }) {
  const { t } = useTranslation("pond");
  return (
    <div className="min-w-0 text-sm leading-6">
      <p className="font-semibold text-slate-800">{t("feeding.directTitle")}</p>
      <p className="text-slate-600">
        {t("feeding.directBody", {
          unfed: POND_RULES.unfedDayPercent,
          absent: POND_RULES.absentDayPercent,
        })}
      </p>
      {dolphin && (
        <p className="mt-1 font-medium text-sky-800">
          {dolphin.dailyBurnGrams > 0
            ? t("feeding.notFedToday")
            : t("feeding.fedToday")}
        </p>
      )}
    </div>
  );
}
