import axios from "axios";

export class ApiError extends Error {
  constructor({
    message,
    status = 0,
    title = "",
    fieldErrors = {},
    code = "",
    originalError,
  }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.title = title;
    this.fieldErrors = fieldErrors;
    this.code = code;
    this.originalError = originalError;
  }
}

export function normalizeApiError(
  error,
  fallback = "Something went wrong. Please try again.",
) {
  if (error instanceof ApiError) return error;
  if (axios.isCancel(error) || error?.code === "ERR_CANCELED") {
    return new ApiError({
      message: "Request cancelled.",
      code: "CANCELLED",
      originalError: error,
    });
  }
  if (!axios.isAxiosError(error)) {
    return new ApiError({
      message: error instanceof Error ? error.message : fallback,
      originalError: error,
    });
  }

  const data = error.response?.data;
  const fieldErrors =
    data?.errors && typeof data.errors === "object"
      ? Object.fromEntries(
          Object.entries(data.errors).map(([key, value]) => [
            key,
            Array.isArray(value) ? value : [String(value)],
          ]),
        )
      : {};
  const firstFieldError = Object.values(fieldErrors).flat()[0];
  const status = error.response?.status ?? 0;
  const statusMessages = {
    400: "Please review the highlighted information.",
    401: "Your session has expired. Please sign in again.",
    403: "You do not have permission to perform this action.",
    404: "This item no longer exists.",
    409: "This information changed while you were editing it. Reload the latest version and try again.",
  };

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
    code: data?.code || error.code || "",
    originalError: error,
  });
}
