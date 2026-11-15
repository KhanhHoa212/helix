import client from "@/shared/api/client";
import type {
  VocabAnswerResult,
  VocabLesson,
  VocabNotebook,
  VocabOverview,
  VocabStudyState,
  VocabTest,
  VocabTestResult,
} from "./vocabTypes";

const base = "/student/vocab";

export const vocabApi = {
  overview: async (): Promise<VocabOverview> =>
    (await client.get<VocabOverview>(base)).data,
  lesson: async (list: number, lesson: number): Promise<VocabLesson> =>
    (await client.get<VocabLesson>(`${base}/lists/${list}/lessons/${lesson}`))
      .data,
  notebook: async (): Promise<VocabNotebook> =>
    (await client.get<VocabNotebook>(`${base}/notebook`)).data,
  startStudy: async (list: number, lesson: number): Promise<VocabStudyState> =>
    (await client.post<VocabStudyState>(`${base}/study`, { list, lesson }))
      .data,
  ping: async (sessionId: string): Promise<VocabStudyState> =>
    (await client.post<VocabStudyState>(`${base}/study/${sessionId}/ping`))
      .data,
  startTest: async (list: number, lesson: number): Promise<VocabTest> =>
    (await client.post<VocabTest>(`${base}/tests`, { list, lesson })).data,
  answer: async (
    attemptId: string,
    questionId: number,
    choice: number | null,
    text: string | null,
  ): Promise<VocabAnswerResult> =>
    (
      await client.post<VocabAnswerResult>(
        `${base}/tests/${attemptId}/answers`,
        { questionId, choice, text },
      )
    ).data,
  finish: async (attemptId: string): Promise<VocabTestResult> =>
    (await client.post<VocabTestResult>(`${base}/tests/${attemptId}/finish`))
      .data,
};

export const VOCAB_KEY = ["student-vocab"] as const;
