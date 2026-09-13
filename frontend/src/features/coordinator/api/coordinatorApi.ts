import axiosInstance from '@/shared/api/axiosInstance'
import type { PagedResponse } from '@/shared/types'
import type {
  ProgramDto,
  ProgramDetailDto,
  CourseDto,
  CourseDetailDto,
  ClassDto,
  ClassDetailDto,
  CourseSummaryDto,
  SessionSummaryDto,
  AvailableMentorDto,
  ScheduleSlot,
  ProgramStatus,
  CourseLevel,
  CourseStatus,
  ClassStatus,
} from '../types'

export const coordinatorApi = {
  // Programs API
  getPrograms: async (params?: {
    status?: ProgramStatus
    search?: string
    pageNumber?: number
    pageSize?: number
  }) => {
    const res = await axiosInstance.get<PagedResponse<ProgramDto>>('/programs', { params })
    return res.data
  },

  getProgramById: async (id: number) => {
    const res = await axiosInstance.get<ProgramDetailDto>(`/programs/${id}`)
    return res.data
  },

  createProgram: async (data: {
    name: string
    description?: string | null
    startDate?: string | null
    endDate?: string | null
    hopeSchoolLink?: string | null
  }) => {
    const res = await axiosInstance.post<ProgramDto>('/programs', data)
    return res.data
  },

  updateProgram: async (
    id: number,
    data: {
      id: number
      name: string
      description?: string | null
      status: ProgramStatus
      startDate?: string | null
      endDate?: string | null
      hopeSchoolLink?: string | null
      coordinatorId?: number | null
    }
  ) => {
    const res = await axiosInstance.put<ProgramDto>(`/programs/${id}`, data)
    return res.data
  },

  deleteProgram: async (id: number) => {
    const res = await axiosInstance.delete<{ success: boolean; message: string }>(`/programs/${id}`)
    return res.data
  },

  // Courses API
  getCourses: async (params?: {
    programId?: number
    level?: CourseLevel
    status?: CourseStatus
    search?: string
    pageNumber?: number
    pageSize?: number
  }) => {
    const res = await axiosInstance.get<PagedResponse<CourseDto>>('/courses', { params })
    return res.data
  },

  getCourseById: async (id: number) => {
    const res = await axiosInstance.get<CourseDetailDto>(`/courses/${id}`)
    return res.data
  },

  createCourse: async (data: {
    programId: number
    name: string
    level: CourseLevel
    goal?: string | null
    description?: string | null
  }) => {
    const res = await axiosInstance.post<CourseDto>('/courses', data)
    return res.data
  },

  updateCourse: async (
    id: number,
    data: {
      id: number
      name: string
      level: CourseLevel
      goal?: string | null
      description?: string | null
      status: CourseStatus
    }
  ) => {
    const res = await axiosInstance.put<CourseDto>(`/courses/${id}`, data)
    return res.data
  },

  deleteCourse: async (id: number) => {
    const res = await axiosInstance.delete<{ success: boolean; message: string }>(`/courses/${id}`)
    return res.data
  },

  // Classes API
  getClasses: async (params?: {
    courseId?: number
    programId?: number
    mentorId?: number
    status?: ClassStatus
    search?: string
    pageNumber?: number
    pageSize?: number
  }) => {
    const res = await axiosInstance.get<PagedResponse<ClassDto>>('/classes', { params })
    return res.data
  },

  getClassById: async (id: number) => {
    const res = await axiosInstance.get<ClassDetailDto>(`/classes/${id}`)
    return res.data
  },

  createClass: async (data: {
    courseId: number
    name: string
    capacity: number
    startDate?: string | null
    endDate?: string | null
    schedulePattern?: string | null
    scheduleSlots?: ScheduleSlot[] | null
    mentorId?: number | null
  }) => {
    const res = await axiosInstance.post<ClassDto>('/classes', data)
    return res.data
  },

  updateClass: async (
    id: number,
    data: {
      id: number
      name: string
      capacity: number
      status: ClassStatus
      startDate?: string | null
      endDate?: string | null
      schedulePattern?: string | null
      scheduleSlots?: ScheduleSlot[] | null
      mentorId?: number | null
    }
  ) => {
    const res = await axiosInstance.put<ClassDto>(`/classes/${id}`, data)
    return res.data
  },

  deleteClass: async (id: number) => {
    const res = await axiosInstance.delete<{ success: boolean; message: string }>(`/classes/${id}`)
    return res.data
  },

  assignMentor: async (classId: number, mentorId: number) => {
    const res = await axiosInstance.post<ClassDto>(`/classes/${classId}/assign-mentor`, { mentorId })
    return res.data
  },

  removeMentor: async (classId: number) => {
    const res = await axiosInstance.post<ClassDto>(`/classes/${classId}/remove-mentor`)
    return res.data
  },

  generateSessions: async (
    classId: number,
    data: {
      startDate: string
      endDate: string
      daysOfWeek?: number[]
      startTime?: string
      endTime?: string
      meetingLink?: string | null
      notes?: string | null
      slots?: ScheduleSlot[] | null
    }
  ) => {
    const res = await axiosInstance.post<SessionSummaryDto[]>(
      `/classes/${classId}/generate-sessions`,
      data
    )
    return res.data
  },

  getAvailableMentors: async () => {
    const res = await axiosInstance.get<AvailableMentorDto[]>('/classes/available-mentors')
    return res.data
  },
}
