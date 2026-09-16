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
  deadline?: string | null
}

export interface AddQuestionPayload {
  skillAreaId: number
  level: CourseLevel
  type: QuestionType
  content: string
  points: number
  visibility: QuestionVisibility
  allowPracticeReuse: boolean
  options: Array<{ content: string; isCorrect: boolean }>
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

  getStudentLatestResult: async (studentId: number) => {
    const res = await axiosInstance.get<LatestResultDto | null>(
      `/assessments/students/${studentId}/latest-result`
    )
    return res.data
  },

  getPlacementOverview: async (params?: {
    level?: CourseLevel
    search?: string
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
