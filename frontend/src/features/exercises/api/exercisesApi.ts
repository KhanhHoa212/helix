import client from "@/shared/api/client";
import type {
  ExerciseAnswer,
  ExerciseAudio,
  ExerciseDraft,
  ExerciseExtractionProgress,
  ExerciseImportResult,
  ExerciseReview,
  StudentExercise,
} from "@/features/exercises/types";

const path = (id: number) => `/assignments/${id}/exercise`;
export const exercisesApi = {
  useLibraryAudio: async (
    id: number,
    materialId: number,
  ): Promise<ExerciseAudio> =>
    (
      await client.post<ExerciseAudio>(
        `${path(id)}/audio/from-library/${materialId}`,
      )
    ).data,
  saveAudioToLibrary: async (id: number, storageKey: string): Promise<void> => {
    await client.post(`${path(id)}/audio/save-to-library`, { storageKey });
  },
  uploadAudio: async (
    id: number,
    file: File,
    onProgress: (percent: number) => void,
  ): Promise<ExerciseAudio> => {
    const form = new FormData();
    form.append("file", file);
    return (
      await client.post<ExerciseAudio>(`${path(id)}/audio`, form, {
        onUploadProgress: (event) =>
          onProgress(
            event.total ? Math.round((event.loaded / event.total) * 100) : 0,
          ),
      })
    ).data;
  },
  audioUrl: async (
    id: number,
    reference: { questionId: string } | { storageKey: string },
    signal?: AbortSignal,
  ): Promise<string> =>
    (
      await client.get<string>(`${path(id)}/audio/access-url`, {
        params: reference,
        signal,
      })
    ).data,
  review: async (id: number, signal?: AbortSignal) =>
    (await client.get<ExerciseReview>(`${path(id)}/review`, { signal })).data,
  import: async (
    id: number,
    file: File,
    onProgress: (percent: number) => void,
    expectedUpdatedAt?: string,
  ): Promise<ExerciseImportResult> => {
    const data = new FormData();
    data.append("file", file);
    if (expectedUpdatedAt) data.append("expectedUpdatedAt", expectedUpdatedAt);
    return (
      await client.post<ExerciseImportResult>(`${path(id)}/import`, data, {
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
  // One AI batch per request; the server keeps each one under its 200 s budget.
  extract: async (id: number, batch: number, signal?: AbortSignal) =>
    (
      await client.post<ExerciseExtractionProgress>(
        `${path(id)}/extract/${batch}`,
        undefined,
        { timeout: 230000, signal },
      )
    ).data,
  finishExtraction: async (id: number) =>
    (
      await client.post<ExerciseExtractionProgress>(
        `${path(id)}/extract/finish`,
      )
    ).data,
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
