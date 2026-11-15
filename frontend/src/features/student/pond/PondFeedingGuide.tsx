import { useTranslation } from "@/shared/i18n";
import { formatKg, speciesProfile, PREVIEW_ITEMS } from "./pondCatalog";
import type { PondDolphin } from "./pondTypes";

export function PondFeedingGuide({
  species,
  dolphin,
}: {
  species: string;
  dolphin?: PondDolphin;
}) {
  const { t } = useTranslation("pond");
  const style = speciesProfile(species).growthStyle;
  const history = (dolphin?.dietHistory ?? "").split(",").filter(Boolean);
  let detail: string | null = null;
  if (dolphin) {
    switch (style) {
      case "variety": {
        const names = history
          .map((key) => t(`items.${key}`, { defaultValue: key }))
          .join(", ");
        detail = [
          t("feeding.varietyProgress", { count: history.length }),
          names,
        ]
          .filter(Boolean)
          .join(" · ");
        break;
      }
      case "rhythm":
        detail = t("feeding.rhythmProgress", {
          count: dolphin.feedingCycle ?? 0,
        });
        break;
      case "feast":
        detail = t("feeding.feastProgress", {
          kg: formatKg(dolphin.storedNutritionGrams ?? 0),
        });
        break;
      case "combo": {
        const previous = PREVIEW_ITEMS.find(
          (item) => item.key === history.at(-1),
        );
        if (previous)
          detail = t("feeding.lastPortion", {
            portion: t(
              previous.growthGrams <= 1300 ? "feeding.small" : "feeding.large",
            ),
          });
        break;
      }
    }
  }
  return (
    <div className="min-w-0 text-sm leading-6">
      <p className="font-semibold text-slate-800">
        {t(`feeding.styles.${style}.name`)}
      </p>
      <p className="text-slate-600">{t(`feeding.styles.${style}.body`)}</p>
      {detail && <p className="mt-1 font-medium text-sky-800">{detail}</p>}
    </div>
  );
}
