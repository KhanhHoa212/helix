import client from "@/shared/api/client";
import type {
  ApproveSubmissionAiFeedbackRequest,
  SubmissionAiFeedback,
  SubmissionAiFeedbackReviewResult,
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

  /** Assigned mentor approves (optionally edited) AI essay feedback for the student. */
  approveAiFeedback: async (
    submissionId: number,
    request: ApproveSubmissionAiFeedbackRequest,
  ): Promise<SubmissionAiFeedbackReviewResult> =>
    (
      await client.post<SubmissionAiFeedbackReviewResult>(
        `/submissions/${submissionId}/ai-feedback/approve`,
        request,
      )
    ).data,
};
