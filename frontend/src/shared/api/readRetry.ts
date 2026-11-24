/**
 * One automatic retry for reads that failed on the way to or from the server.
 *
 * Only GET and HEAD are replayed: reading twice cannot change data. Writes are never
 * retried automatically, because a write whose reply was lost may already be saved and a
 * replay would apply it twice. The server does not retry either, for the same reason.
 *
 * Kept free of the HTTP library so it can be tested on its own; client.ts wires it in.
 */
export const READ_RETRY_DELAY_MS = 600;
const RETRYABLE_STATUS = new Set([502, 503, 504]);
const READ_METHODS = new Set(["get", "head"]);
// Connection-level failures with no reply: browsers report ERR_NETWORK, Node reports the socket error.
// Timeouts (ECONNABORTED, ETIMEDOUT) are left out: retrying would double an already long wait.
const DROPPED_CONNECTION = new Set([
  "ERR_NETWORK",
  "ECONNRESET",
  "ECONNREFUSED",
  "EPIPE",
  "EAI_AGAIN",
]);

/** The parts of a request config this module reads or marks. */
export interface ReadRetryConfig {
  method?: string;
  signal?: { aborted?: boolean } | AbortSignal;
  __readRetried?: boolean;
}

/** The parts of an HTTP client error this module reads. */
export interface ReadRetryError {
  isAxiosError?: boolean;
  code?: string;
  config?: ReadRetryConfig;
  response?: { status: number };
}

export function shouldRetryRead(error: unknown): boolean {
  const failure = error as ReadRetryError | null;
  if (!failure?.isAxiosError || failure.code === "ERR_CANCELED") return false;
  const config = failure.config;
  if (!config || config.__readRetried || config.signal?.aborted) return false;
  if (!READ_METHODS.has((config.method ?? "get").toLowerCase())) return false;
  if (!failure.response) return DROPPED_CONNECTION.has(failure.code ?? "");
  // Gateway and availability errors happen before the API handled the request.
  return RETRYABLE_STATUS.has(failure.response.status);
}

function wait(ms: number, signal?: ReadRetryConfig["signal"]) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (signal && "addEventListener" in signal)
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true },
      );
  });
}

/** Marks the request as retried, waits briefly, then sends it once more through `send`. */
export async function retryReadOnce<TConfig extends ReadRetryConfig, TResult>(
  send: (config: TConfig) => Promise<TResult>,
  error: { config?: TConfig },
  delayMs = READ_RETRY_DELAY_MS,
): Promise<TResult> {
  const config = error.config as TConfig;
  config.__readRetried = true;
  await wait(delayMs, config.signal);
  return send(config);
}
