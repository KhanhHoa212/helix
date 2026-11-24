import { aiFeedbackApi } from "@/features/exercises/api/aiFeedbackApi";
import { normalizeApiError } from "@/shared/api/apiError";

/**
 * Questions sent per "generate" request. Must stay <= the server's per-request cap (30).
 * With 5 concurrent model calls per request a batch finishes well inside the server's 90 s
 * timeout, and 60 questions need 4 requests, under the 15 requests/minute AI rate limit.
 */
export const AI_FEEDBACK_BATCH_SIZE = 15;
/** Wait used when a 429 response carries no usable `Retry-After`. */
export const RATE_LIMIT_DEFAULT_WAIT_SECONDS = 20;
export const RATE_LIMIT_MAX_WAIT_SECONDS = 60;
export const RATE_LIMIT_MAX_RETRIES = 2;

export interface AiFeedbackBatchProgress {
  /** Questions finished (generated, skipped or failed) so far. */
  done: number;
  total: number;
  /** Seconds left while waiting for the rate limit to reset; undefined otherwise. */
  waitingSeconds?: number;
}

export type AiFeedbackBatchStopReason = "rateLimited" | "conflict" | "aborted";

export interface AiFeedbackBatchOutcome {
  generated: number;
  skipped: number;
  failedIds: string[];
  failureReasons: Record<string, string>;
  /** Set when the loop ended early; every question not processed is then in `failedIds`. */
  stoppedBy?: AiFeedbackBatchStopReason;
  /** Server/user-facing message of the error that ended or failed part of the run. */
  errorMessage?: string;
}

export function chunkIds<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export function rateLimitWaitSeconds(retryAfterSeconds?: number): number {
  const wait = retryAfterSeconds ?? RATE_LIMIT_DEFAULT_WAIT_SECONDS;
  return Math.min(Math.max(wait, 1), RATE_LIMIT_MAX_WAIT_SECONDS);
}

function abortableDelay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = window.setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

interface GenerateInBatchesOptions {
  assignmentId: number;
  questionIds: string[];
  signal: AbortSignal;
  onProgress?: (progress: AiFeedbackBatchProgress) => void;
  /** Called after every request that completed, so results can be shown progressively. */
  onChunkDone?: () => void;
}

/**
 * Generates feedback for `questionIds` one bounded request at a time (the server serializes
 * runs per assignment and caps the batch size). A 429 waits and retries the same chunk; a 409
 * stops the run; the questions that were not generated are returned in `failedIds`.
 */
export async function generateFeedbackInBatches({
  assignmentId,
  questionIds,
  signal,
  onProgress,
  onChunkDone,
}: GenerateInBatchesOptions): Promise<AiFeedbackBatchOutcome> {
  const outcome: AiFeedbackBatchOutcome = {
    generated: 0,
    skipped: 0,
    failedIds: [],
    failureReasons: {},
  };
  const total = questionIds.length;
  const chunks = chunkIds(questionIds, AI_FEEDBACK_BATCH_SIZE);
  let done = 0;
  onProgress?.({ done, total });

  const stop = (
    reason: AiFeedbackBatchStopReason,
    fromChunkIndex: number,
    message?: string,
  ) => {
    outcome.stoppedBy = reason;
    if (message) outcome.errorMessage = message;
    outcome.failedIds.push(...chunks.slice(fromChunkIndex).flat());
    return outcome;
  };

  for (let index = 0; index < chunks.length; index += 1) {
    const chunk = chunks[index];
    let retries = 0;
    for (;;) {
      if (signal.aborted) return stop("aborted", index);
      try {
        const result = await aiFeedbackApi.generate(assignmentId, chunk, signal);
        outcome.generated += result.questionsGenerated;
        outcome.skipped += result.questionsSkipped;
        outcome.failedIds.push(...result.failedQuestionIds);
        Object.assign(outcome.failureReasons, result.failureReasons ?? {});
        break;
      } catch (error) {
        if (signal.aborted) return stop("aborted", index);
        const apiError = normalizeApiError(error);
        if (apiError.code === "CANCELLED") return stop("aborted", index);
        if (apiError.status === 409) {
          return stop("conflict", index, apiError.message);
        }
        if (apiError.status === 429) {
          if (retries >= RATE_LIMIT_MAX_RETRIES) {
            return stop("rateLimited", index, apiError.message);
          }
          retries += 1;
          const wait = rateLimitWaitSeconds(apiError.retryAfterSeconds);
          for (let left = wait; left > 0; left -= 1) {
            if (signal.aborted) return stop("aborted", index);
            onProgress?.({ done, total, waitingSeconds: left });
            await abortableDelay(1000, signal);
          }
          onProgress?.({ done, total });
          continue;
        }
        // Any other failure fails this chunk only; later chunks may still succeed.
        outcome.failedIds.push(...chunk);
        outcome.errorMessage = apiError.message;
        for (const id of chunk) outcome.failureReasons[id] = apiError.message;
        break;
      }
    }
    done += chunk.length;
    onProgress?.({ done, total });
    onChunkDone?.();
  }
  return outcome;
}
