import client from "@/shared/api/client";
import type {
  SubmissionAiFeedback,
  SubmissionExerciseReview,
} from "@/features/submissions/types";

export const submissionAiFeedbackApi = {
  getExerciseReview: async (
    submissionId: number,
    signal?: AbortSignal,
  ): Promise<SubmissionExerciseReview> =>
    (
      await client.get<SubmissionExerciseReview>(
        `/submissions/${submissionId}/exercise-review`,
        { signal },
      )
    ).data,

  getAiFeedback: async (
    submissionId: number,
    signal?: AbortSignal,
  ): Promise<SubmissionAiFeedback> =>
    (
      await client.get<SubmissionAiFeedback>(
        `/submissions/${submissionId}/ai-feedback`,
        { signal },
      )
    ).data,
};

