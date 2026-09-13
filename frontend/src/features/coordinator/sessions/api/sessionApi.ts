import axiosInstance from '@/shared/api/axiosInstance'
import type { CreateSessionInput, SessionDto, SessionListParams, SessionOptions, SessionPage } from '@/features/coordinator/sessions/types'

export const coordinatorSessionApi = {
  async list(params: SessionListParams): Promise<SessionPage> {
    const response = await axiosInstance.get<SessionPage>('/sessions', { params })
    return response.data
  },

  async create(input: CreateSessionInput): Promise<SessionDto> {
    const response = await axiosInstance.post<SessionDto>('/sessions', input)
    return response.data
  },

  async options(): Promise<SessionOptions> {
    return (await axiosInstance.get<SessionOptions>('/sessions/options')).data
  },

  async update(session: SessionDto, input: CreateSessionInput): Promise<SessionDto> {
    return (await axiosInstance.put<SessionDto>(`/sessions/${session.id}/schedule`, {
      sessionDate: input.sessionDate,
      mentorId: input.mentorId,
      startTime: input.startTime,
      endTime: input.endTime,
      meetingLink: input.meetingLink,
      expectedUpdatedAt: session.updatedAt,
    })).data
  },

  async cancel(session: SessionDto): Promise<SessionDto> {
    const response = await axiosInstance.post<SessionDto>(`/sessions/${session.id}/cancel`, {
      expectedUpdatedAt: session.updatedAt,
    })
    return response.data
  },
}
