import type { TFunction } from "i18next";

// Translate the built-in taxonomy by code; preserve custom content names.
export function catalogGroupLabel(
  t: TFunction,
  code: string,
  fallback: string,
) {
  return t(
    `assessments:authoring.${code.startsWith("TOP-") ? "topicsList" : "objectives"}.${code}`,
    {
      defaultValue: fallback,
    },
  );
}
