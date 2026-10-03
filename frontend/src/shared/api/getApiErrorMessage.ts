import { normalizeApiError } from "@/shared/api/apiError";

export function getApiErrorMessage(error: unknown, fallback: string): string {
  return normalizeApiError(error, fallback).message;
}
