import type { PagedResponse } from '@/shared/types'

export type SessionStatus = 'Upcoming' | 'Done' | 'Cancelled'

export interface SessionDto {
  id: number
  classId: number
  className: string
  mentorId: number
  mentorName: string
  sessionDate: string
  startTime: string
  endTime: string
  status: SessionStatus
  meetingLink?: string
  recordingLink?: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export type SessionPage = PagedResponse<SessionDto>

export interface CreateSessionInput {
  classId: number
  mentorId: number
  sessionDate: string
  startTime: string
  endTime: string
  meetingLink?: string
  notes?: string
}

export interface SessionOption {
  id: number
  name: string
}

export interface SessionOptions {
  classes: SessionOption[]
  mentors: SessionOption[]
}

export interface SessionListParams {
  pageNumber: number
  pageSize: number
  classId?: number
  status?: SessionStatus
}
