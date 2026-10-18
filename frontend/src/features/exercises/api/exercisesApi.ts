import client from "@/shared/api/client";
import type {
  ExerciseAnswer,
  ExerciseDraft,
  ExerciseReview,
  StudentExercise,
} from "@/features/exercises/types";

const path = (id: number) => `/assignments/${id}/exercise`;
export const exercisesApi = {
  review: async (id: number, signal?: AbortSignal) =>
    (await client.get<ExerciseReview>(`${path(id)}/review`, { signal })).data,
  import: async (
    id: number,
    file: File,
    onProgress: (percent: number) => void,
    expectedUpdatedAt?: string,
  ): Promise<{ updatedAt: string }> => {
    const data = new FormData();
    data.append("file", file);
    if (expectedUpdatedAt) data.append("expectedUpdatedAt", expectedUpdatedAt);
    return (
      await client.post<{ updatedAt: string }>(`${path(id)}/import`, data, {
        onUploadProgress: (e) =>
          onProgress(e.total ? Math.round((e.loaded / e.total) * 100) : 0),
      })
    ).data;
  },
  save: async (
    id: number,
    expectedUpdatedAt: string,
    draft: ExerciseDraft,
    approve: boolean,
  ) => {
    await client.put(`${path(id)}/draft`, {
      expectedUpdatedAt,
      draft,
      approve,
    });
  },
  retry: async (id: number, expectedUpdatedAt: string) => {
    await client.post(`${path(id)}/retry`, { expectedUpdatedAt });
  },
  student: async (id: number, signal?: AbortSignal) =>
    (await client.get<StudentExercise>(path(id), { signal })).data,
  saveResponse: async (
    id: number,
    answers: ExerciseAnswer[],
    expectedUpdatedAt: string | null,
  ) =>
    (
      await client.put<{ updatedAt: string }>(`${path(id)}/response`, {
        answers,
        expectedUpdatedAt,
      })
    ).data,
  submit: async (
    id: number,
    answers: ExerciseAnswer[],
    idempotencyKey: string,
  ) => {
    await client.post(`${path(id)}/submit`, { answers, idempotencyKey });
  },
};
