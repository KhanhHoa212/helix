import type { LooseT } from "./reportShared";

/** Fixed color per known `AiUsageErrorCodes` value; the same on every day and feature. */
const ERROR_CODE_COLORS: Record<string, string> = {
  AI_TIMEOUT: "var(--chart-2)",
  AI_RATE_LIMITED: "var(--chart-4)",
  AI_QUOTA_EXHAUSTED: "var(--chart-5)",
  AI_UNAVAILABLE: "var(--chart-1)",
  AI_MODEL_UNAVAILABLE: "var(--blue-300)",
  AI_ACCESS_DENIED: "var(--orange-800)",
  AI_REQUEST_FAILED: "var(--tone-warning-fill)",
  AI_INVALID_RESPONSE: "var(--chart-3)",
  AI_NOT_SENT: "var(--ink-2)",
  AI_FAILED: "var(--tone-critical-fill)",
};

export function errorCodeColor(code: string): string {
  return ERROR_CODE_COLORS[code] ?? "var(--ink-3)";
}

/** Translated label of a known error code, otherwise the raw code. */
export function errorCodeLabel(code: string, tr: LooseT): string {
  const key = `aiReports.errors.labels.${code}`;
  const label = tr(key);
  // i18next returns the key itself when no translation exists.
  return label === key || label.endsWith(key) ? code : label;
}
