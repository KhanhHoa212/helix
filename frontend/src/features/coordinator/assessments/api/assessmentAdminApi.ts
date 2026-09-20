import axiosInstance from '@/shared/api/axiosInstance'
import type { PagedResponse } from '@/shared/types'
import type {
  AdminAssessmentDto,
  AssessmentDetailDto,
  AssessmentPurpose,
  AssessmentStatus,
  BankDto,
  BankType,
  CourseLevel,
  LatestResultDto,
  PlacementHistoryItem,
  PlacementOverviewResponse,
  PlacementProgressStatus,
  QuestionType,
  QuestionVisibility,
  SkillAreaDto,
} from '../types'

export interface CreateAssessmentPayload {
  title: string
  description?: string | null
  purpose: AssessmentPurpose
  bankId: number
  classId?: number | null
  programId?: number | null
  timeLimitMinutes: number
  maxAttempts: number
  elementaryThreshold: number
  intermediateThreshold: number
  isStaged: boolean
  branchThreshold: number
  deadline?: string | null
}

export interface UpdateAssessmentPayload {
  title: string
  description?: string | null
  timeLimitMinutes: number
  elementaryThreshold: number
  intermediateThreshold: number
  isStaged: boolean
  branchThreshold: number
  deadline?: string | null
  expectedUpdatedAt: string
}

export interface AddQuestionPayload {
  skillAreaId: number
  level: CourseLevel
  type: QuestionType
  content: string
  points: number
  visibility: QuestionVisibility
  allowPracticeReuse: boolean
  stage: number
  audioStorageKey?: string | null
  audioTranscript?: string | null
  allowedPlays: number
  options: Array<{ content: string; isCorrect: boolean }>
}

export interface UpdateQuestionPayload {
  content: string
  points: number
  type: QuestionType
  allowPracticeReuse: boolean
  audioStorageKey?: string | null
  audioTranscript?: string | null
  allowedPlays: number
  options: Array<{ optionId?: number | null; content: string; isCorrect: boolean }>
  expectedUpdatedAt: string
}

export const assessmentAdminApi = {
  getAssessments: async (params?: {
    purpose?: AssessmentPurpose
    status?: AssessmentStatus
    pageNumber?: number
    pageSize?: number
  }) => {
    const res = await axiosInstance.get<PagedResponse<AdminAssessmentDto>>('/assessments', {
      params,
    })
    return res.data
  },

  getDetail: async (id: number) => {
    const res = await axiosInstance.get<AssessmentDetailDto>(`/assessments/${id}`)
    return res.data
  },

  create: async (payload: CreateAssessmentPayload) => {
    const res = await axiosInstance.post<AdminAssessmentDto>('/assessments', payload)
    return res.data
  },

  publish: async (id: number, expectedUpdatedAt: string) => {
    const res = await axiosInstance.post<AdminAssessmentDto>(`/assessments/${id}/publish`, {
      expectedUpdatedAt,
    })
    return res.data
  },

  archive: async (id: number, expectedUpdatedAt: string) => {
    const res = await axiosInstance.post<AdminAssessmentDto>(`/assessments/${id}/archive`, {
      expectedUpdatedAt,
    })
    return res.data
  },

  addQuestion: async (assessmentId: number, payload: AddQuestionPayload) => {
    const res = await axiosInstance.post<number>(
      `/assessments/${assessmentId}/questions`,
      payload
    )
    return res.data
  },

  update: async (id: number, payload: UpdateAssessmentPayload) => {
    const res = await axiosInstance.put<AdminAssessmentDto>(`/assessments/${id}`, payload)
    return res.data
  },

  updateQuestion: async (questionId: number, payload: UpdateQuestionPayload) => {
    await axiosInstance.put(`/assessments/questions/${questionId}`, payload)
  },

  deactivateQuestion: async (questionId: number, expectedUpdatedAt: string) => {
    await axiosInstance.post(`/assessments/questions/${questionId}/deactivate`, {
      expectedUpdatedAt,
    })
  },

  reorderQuestions: async (
    assessmentId: number,
    questionIds: number[],
    expectedUpdatedAt: string,
  ) => {
    await axiosInstance.post(`/assessments/${assessmentId}/questions/reorder`, {
      questionIds,
      expectedUpdatedAt,
    })
  },

  getBanks: async (type?: BankType) => {
    const res = await axiosInstance.get<BankDto[]>('/assessments/banks', {
      params: type ? { type } : undefined,
    })
    return res.data
  },

  getSkillAreas: async () => {
    const res = await axiosInstance.get<SkillAreaDto[]>('/skillareas')
    return res.data
  },

  uploadAudio: async (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    const res = await axiosInstance.post<{ storageKey: string }>(
      '/files/upload',
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' } }
    )
    return res.data
  },

  getStudentLatestResult: async (studentId: number, attemptId?: number | null) => {
    const res = await axiosInstance.get<LatestResultDto | null>(
      `/assessments/students/${studentId}/latest-result`,
      { params: attemptId ? { attemptId } : undefined },
    )
    return res.data
  },

  getPlacementOverview: async (params?: {
    level?: CourseLevel
    search?: string
    status?: PlacementProgressStatus
    pageNumber?: number
    pageSize?: number
  }) => {
    const res = await axiosInstance.get<PlacementOverviewResponse>(
      '/assessments/placement-overview',
      { params }
    )
    return res.data
  },

  getStudentPlacementHistory: async (studentId: number) => {
    const res = await axiosInstance.get<PlacementHistoryItem[]>(
      `/assessments/students/${studentId}/placement-history`
    )
    return res.data
  },
}
