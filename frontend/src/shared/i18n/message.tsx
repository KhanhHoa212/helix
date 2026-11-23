import type { ParseKeys } from "i18next";
import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { useTranslation } from "./index";
import { namespaces, translate } from "./config";
import { getErrorMessage } from "./errorMessages";

/** Store a message's meaning, then resolve its wording at display time. */
export interface UiMessage {
  key: ParseKeys<typeof namespaces>;
  values?: Record<string, string | number>;
}
export type UiError = UiMessage | ApiError | null;

export function formatUiMessage(message: UiError | undefined): string {
  if (!message) return "";
  return "key" in message
    ? translate(message.key, message.values)
    : getErrorMessage(message);
}

/** Preserve coded and legacy API details; use semantic copy only when no detail exists. */
export function normalizeUiError(
  error: unknown,
  fallback: UiMessage,
): ApiError | UiMessage {
  const normalized = normalizeApiError(error, "");
  return normalized.code || normalized.message ? normalized : fallback;
}

/** Toasts remain reactive after the dialog which created them has closed. */
export function UiNotice({ message }: { message: UiMessage | ApiError }) {
  useTranslation();
  return <>{formatUiMessage(message)}</>;
}
