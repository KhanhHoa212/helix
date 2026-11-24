import axios from "axios";

export const isAxiosError = axios.isAxiosError;

export interface ValidationIssue {
  field: string;
  code: string;
  message: string;
  parameters?: Record<string, number>;
}

interface ProblemDetails {
  title?: string;
  detail?: string;
  message?: string;
  code?: string;
  errors?: Record<string, string[] | string>;
  validationIssues?: ValidationIssue[];
}

interface ApiErrorOptions {
  message: string;
  status?: number;
  title?: string;
  fieldErrors?: Record<string, string[]>;
  validationIssues?: ValidationIssue[];
  code?: string;
  retryAfterSeconds?: number;
  originalError?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly title: string;
  readonly fieldErrors: Record<string, string[]>;
  readonly code: string;
  readonly validationIssues: ValidationIssue[];
  /** Seconds from the `Retry-After` response header (rate-limited requests), when present. */
  readonly retryAfterSeconds?: number;
  readonly originalError?: unknown;

  constructor({
    message,
    status = 0,
    title = "",
    fieldErrors = {},
    validationIssues = [],
    code = "",
    retryAfterSeconds,
    originalError,
  }: ApiErrorOptions) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.fieldErrors = fieldErrors;
    this.validationIssues = validationIssues;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
    this.originalError = originalError;
  }
}

const statusMessages: Record<number, string> = {
  400: "Please review the highlighted information.",
  401: "Your session has expired. Please sign in again.",
  403: "You do not have permission to perform this action.",
  404: "This item no longer exists.",
  409: "This information changed while you were editing it. Reload the latest version and try again.",
  429: "Too many requests. Please wait a moment and try again.",
};

function parseRetryAfterSeconds(headers: unknown): number | undefined {
  if (!headers || typeof headers !== "object") return undefined;
  const record = headers as Record<string, unknown>;
  const raw =
    typeof (headers as { get?: unknown }).get === "function"
      ? (headers as { get: (name: string) => unknown }).get("retry-after")
      : (record["retry-after"] ?? record["Retry-After"]);
  const value = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function normalizeApiError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): ApiError {
  if (error instanceof ApiError) return error;
  if (axios.isCancel(error)) {
    return new ApiError({
      message: "Request cancelled.",
      code: "CANCELLED",
      originalError: error,
    });
  }
  if (!axios.isAxiosError<ProblemDetails>(error)) {
    return new ApiError({
      message: error instanceof Error ? error.message : fallback,
      code:
        error instanceof Error &&
        "code" in error &&
        typeof error.code === "string"
          ? error.code
          : "",
      originalError: error,
    });
  }

  const data = error.response?.data;
  const fieldErrors = data?.errors
    ? Object.fromEntries(
        Object.entries(data.errors).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.map(String) : [String(value)],
        ]),
      )
    : {};
  const firstFieldError = Object.values(fieldErrors).flat()[0];
  const status = error.response?.status ?? 0;

  return new ApiError({
    message:
      firstFieldError ||
      data?.detail ||
      data?.message ||
      data?.title ||
      statusMessages[status] ||
      (!status
        ? "Unable to reach the server. Check your connection and try again."
        : fallback),
    title: data?.title || "",
    status,
    fieldErrors,
    validationIssues: Array.isArray(data?.validationIssues)
      ? data.validationIssues
      : [],
    retryAfterSeconds: parseRetryAfterSeconds(error.response?.headers),
    code:
      data?.code ||
      (!firstFieldError && !data?.detail && !data?.message && !data?.title
        ? !status
          ? "NETWORK_ERROR"
          : statusMessages[status]
            ? `HTTP_${status}`
            : "UNEXPECTED_ERROR"
        : error.code || ""),
    originalError: error,
  });
}

/**
 * Requests with `responseType: "blob"` receive error bodies as Blobs, which
 * `normalizeApiError` cannot read. Use as `throw await apiErrorFromBlobResponse(error)`
 * in a catch block: a Blob error response is decoded into an `ApiError` carrying the
 * server message, field errors and `code`; any other error is returned unchanged.
 * `fallback` replaces the status-based message when the body has no usable message.
 */
export async function apiErrorFromBlobResponse(
  error: unknown,
  fallback?: string,
): Promise<unknown> {
  if (!axios.isAxiosError(error) || !(error.response?.data instanceof Blob)) {
    return error;
  }
  const status = error.response.status;
  const defaultMessage =
    fallback ||
    statusMessages[status] ||
    "Something went wrong. Please try again.";
  const defaultCode =
    !fallback && statusMessages[status] ? `HTTP_${status}` : "";
  try {
    const parsed = JSON.parse(
      await error.response.data.text(),
    ) as ProblemDetails;
    const fieldErrors: Record<string, string[]> = parsed.errors
      ? Object.fromEntries(
          Object.entries(parsed.errors).map(([key, value]) => [
            key,
            Array.isArray(value) ? value.map(String) : [String(value)],
          ]),
        )
      : {};
    const firstFieldError = Object.values(fieldErrors).flat()[0];
    return new ApiError({
      message: firstFieldError || parsed.message || defaultMessage,
      status,
      title: parsed.title || "",
      fieldErrors,
      validationIssues: Array.isArray(parsed.validationIssues)
        ? parsed.validationIssues
        : [],
      code: parsed.code || defaultCode,
      originalError: error,
    });
  } catch {
    return new ApiError({
      message: defaultMessage,
      status,
      code: defaultCode,
      originalError: error,
    });
  }
}

/** Retries read queries only when the backend explicitly reports transient DB pool saturation. */
export const shouldRetryDatabaseBusy = (
  failureCount: number,
  error: unknown,
): boolean =>
  failureCount < 2 && normalizeApiError(error).code === "DATABASE_BUSY";

export const DATABASE_BUSY_RETRY_DELAY = (attempt: number): number =>
  700 + attempt * 500;
