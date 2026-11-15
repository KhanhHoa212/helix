import client from "@/shared/api/client";
import type {
  ExerciseFeedbackSummary,
  FeedbackItem,
  FeedbackVersion,
  GenerateFeedbackResult,
} from "@/features/exercises/types";

const basePath = (assignmentId: number) =>
  `/assignments/${assignmentId}/exercise/feedback`;

export const aiFeedbackApi = {
  getStatus: async (assignmentId: number, signal?: AbortSignal) =>
    (
      await client.get<ExerciseFeedbackSummary>(basePath(assignmentId), {
        signal,
      })
    ).data,

  generate: async (
    assignmentId: number,
    questionIds?: string[],
    signal?: AbortSignal,
  ) =>
    (
      await client.post<GenerateFeedbackResult>(
        `${basePath(assignmentId)}/generate`,
        { questionIds: questionIds && questionIds.length > 0 ? questionIds : null },
        { signal },
      )
    ).data,

  getHistory: async (
    assignmentId: number,
    questionId: string,
    signal?: AbortSignal,
  ) =>
    (
      await client.get<FeedbackVersion[]>(
        `${basePath(assignmentId)}/${encodeURIComponent(questionId)}/history`,
        { signal },
      )
    ).data,

  updateFeedback: async (
    assignmentId: number,
    questionId: string,
    contentJson: string,
  ) =>
    (
      await client.put<FeedbackItem>(
        `${basePath(assignmentId)}/${encodeURIComponent(questionId)}`,
        { contentJson },
      )
    ).data,

  approve: async (assignmentId: number, questionId: string) =>
    (
      await client.post<FeedbackItem>(
        `${basePath(assignmentId)}/${encodeURIComponent(questionId)}/approve`,
      )
    ).data,

  reject: async (assignmentId: number, questionId: string, reason: string) =>
    (
      await client.post<FeedbackItem>(
        `${basePath(assignmentId)}/${encodeURIComponent(questionId)}/reject`,
        { reason },
      )
    ).data,

  regenerate: async (
    assignmentId: number,
    questionId: string,
    force: boolean = false,
  ) =>
    (
      await client.post<FeedbackItem>(
        `${basePath(assignmentId)}/${encodeURIComponent(questionId)}/regenerate`,
        { force },
      )
    ).data,
};

