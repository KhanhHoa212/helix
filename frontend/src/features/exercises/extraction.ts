import { exercisesApi } from "@/features/exercises/api/exercisesApi";
import type { ExerciseExtractionProgress } from "@/features/exercises/types";
import { ApiError, normalizeApiError } from "@/shared/api/apiError";

/** Codes worth one automatic retry: the next attempt usually succeeds. */
const transientCodes = new Set([
  "EXERCISE_AI_TIMEOUT",
  "EXERCISE_AI_RATE_LIMITED",
  "EXERCISE_AI_UNAVAILABLE",
  "EXERCISE_AI_INVALID_OUTPUT",
  "NETWORK_ERROR",
  "ERR_NETWORK",
  "ECONNABORTED",
]);

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        reject(
          new ApiError({ message: "Request cancelled.", code: "CANCELLED" }),
        );
      },
      { once: true },
    );
  });

/** Progress computed from the review endpoint, used to resume after a reload or a lost response. */
async function currentProgress(
  id: number,
  totalBatches: number,
): Promise<ExerciseExtractionProgress> {
  const review = await exercisesApi.review(id);
  const questions = review.draft?.questions ?? [];
  return {
    status: review.status,
    completedBatches:
      review.status === "processing"
        ? (review.draft?.extractedBatches ?? 0)
        : totalBatches,
    totalBatches,
    questionCount: questions.length,
    needsReviewCount: questions.filter(
      (q) =>
        q.answerOrigin !== "source" &&
        q.kind !== "Essay" &&
        q.kind !== "FillBlank",
    ).length,
    updatedAt: review.updatedAt ?? "",
  };
}

/**
 * Reads the uploaded file with AI, one batch per request, until the server opens the questions for review.
 * Each batch is retried once on a transient failure; other failures stop and can be resumed from the same batch.
 */
export async function runExerciseExtraction(
  id: number,
  start: ExerciseExtractionProgress,
  onProgress: (progress: ExerciseExtractionProgress) => void,
  signal?: AbortSignal,
): Promise<ExerciseExtractionProgress> {
  let progress = start;
  onProgress(progress);
  let retried = false;
  while (
    progress.status === "processing" &&
    progress.completedBatches < progress.totalBatches
  ) {
    if (signal?.aborted)
      throw new ApiError({ message: "Request cancelled.", code: "CANCELLED" });
    try {
      progress = await exercisesApi.extract(
        id,
        progress.completedBatches,
        signal,
      );
      retried = false;
      onProgress(progress);
    } catch (error) {
      const apiError = normalizeApiError(error);
      if (apiError.code === "CANCELLED" || signal?.aborted) throw apiError;
      if (
        apiError.code === "EXERCISE_EXTRACTION_RUNNING" ||
        apiError.code === "EXERCISE_BATCH_ORDER"
      ) {
        // Another tab (or a lost response) moved the run on: wait, then continue from the saved position.
        await wait(4000, signal);
        progress = await currentProgress(id, progress.totalBatches);
        onProgress(progress);
        continue;
      }
      if (!retried && transientCodes.has(apiError.code)) {
        retried = true;
        await wait(2500, signal);
        continue;
      }
      throw apiError;
    }
  }
  return progress;
}

export function extractionPercent(
  progress: ExerciseExtractionProgress | null,
): number {
  if (!progress || progress.totalBatches <= 0) return 0;
  return Math.round((progress.completedBatches / progress.totalBatches) * 100);
}
