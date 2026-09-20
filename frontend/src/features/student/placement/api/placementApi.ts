import client from '@/shared/api/client'
import type {
  ActiveAssessment,
  AttemptQuestion,
  AttemptResult,
  AttemptStage,
  QuestionAudio,
  SkillArea,
  StartAttemptResult,
  SubmitStageResult,
} from '../types'

export const assessmentApi = {
  getActive: async (): Promise<ActiveAssessment[]> => {
    const res = await client.get<ActiveAssessment[]>('/assessments/active')
    return res.data
  },

  startAttempt: async (assessmentId: number): Promise<StartAttemptResult> => {
    const res = await client.post<StartAttemptResult>(
      `/assessments/${assessmentId}/start`
    )
    return res.data
  },

  getAttemptQuestions: async (attemptId: number): Promise<AttemptQuestion[]> => {
    const res = await client.get<AttemptQuestion[]>(
      `/assessments/attempts/${attemptId}/questions`
    )
    return res.data
  },

  getAttemptStage: async (attemptId: number): Promise<AttemptStage> => {
    const res = await client.get<AttemptStage>(
      `/assessments/attempts/${attemptId}/stage`
    )
    return res.data
  },

  submitStage: async (attemptId: number): Promise<SubmitStageResult> => {
    const res = await client.post<SubmitStageResult>(
      `/assessments/attempts/${attemptId}/stage/submit`
    )
    return res.data
  },

  getQuestionAudio: async (questionId: number, attemptId: number): Promise<QuestionAudio> => {
    const res = await client.get<QuestionAudio>(
      `/assessments/questions/${questionId}/audio-url`,
      { params: { attemptId } }
    )
    return res.data
  },

  saveAnswers: async (
    attemptId: number,
    answers: Array<{ questionId: number; selectedOptionIds: number[] }>
  ): Promise<void> => {
    await client.post(`/assessments/attempts/${attemptId}/answers`, {
      answers,
    })
  },

  submitAttempt: async (attemptId: number): Promise<AttemptResult> => {
    const res = await client.post<AttemptResult>(
      `/assessments/attempts/${attemptId}/submit`
    )
    return res.data
  },

  getAttemptResult: async (attemptId: number): Promise<AttemptResult> => {
    const res = await client.get<AttemptResult>(
      `/assessments/attempts/${attemptId}/result`
    )
    return res.data
  },

  getSkillAreas: async (): Promise<SkillArea[]> => {
    const res = await client.get<SkillArea[]>('/skillareas')
    return res.data
  },
}
