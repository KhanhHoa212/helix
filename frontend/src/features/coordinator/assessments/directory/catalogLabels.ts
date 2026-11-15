import type { TFunction } from "i18next";

export function catalogSourceLocation(t: TFunction, location: string): string {
  const match = /^(?:Page (\d+)|Document text)(?: · continued (\d+))?$/.exec(
    location,
  );
  if (!match) return location;
  const label = match[1]
    ? t("assessments:documentFlow.sourcePage", {
        number: Number(match[1]),
        defaultValue: location,
      })
    : t("assessments:documentFlow.sourceText", { defaultValue: location });
  return match[2]
    ? t("assessments:documentFlow.sourceContinued", {
        location: label,
        number: Number(match[2]),
        defaultValue: location,
      })
    : label;
}
