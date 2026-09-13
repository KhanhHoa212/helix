export type ProgramStatus = 'Draft' | 'Active' | 'Completed' | 'Archived'
export type CourseLevel = 'Beginner' | 'Elementary' | 'Intermediate'
export type CourseStatus = 'Active' | 'Archived'
export type ClassStatus = 'Upcoming' | 'InProgress' | 'Completed' | 'Archived'
export type SessionStatus = 'Upcoming' | 'Done' | 'Cancelled'

export interface ProgramDto {
  id: number
  name: string
  description?: string | null
  status: ProgramStatus
  startDate?: string | null
  endDate?: string | null
  coordinatorId?: number | null
  coordinatorName?: string | null
  hopeSchoolLink?: string | null
  coursesCount: number
  createdAt: string
  updatedAt: string
}

export interface CourseSummaryDto {
  id: number
  name: string
  level: CourseLevel
  status: CourseStatus
  goal?: string | null
  classesCount: number
}

export interface ProgramDetailDto {
  id: number
  name: string
  description?: string | null
  status: ProgramStatus
  startDate?: string | null
  endDate?: string | null
  coordinatorId?: number | null
  coordinatorName?: string | null
  hopeSchoolLink?: string | null
  createdAt: string
  updatedAt: string
  courses: CourseSummaryDto[]
}

export interface CourseDto {
  id: number
  programId: number
  programName?: string | null
  name: string
  level: CourseLevel
  goal?: string | null
  description?: string | null
  status: CourseStatus
  classesCount: number
  createdAt: string
  updatedAt: string
}

export interface ScheduleSlot {
  dayOfWeek: number // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  startTime: string // "HH:mm"
  endTime: string // "HH:mm"
}

export interface ClassSummaryDto {
  id: number
  name: string
  capacity: number
  status: ClassStatus
  mentorId?: number | null
  mentorName?: string | null
  startDate?: string | null
  endDate?: string | null
  schedulePattern?: string | null
  scheduleSlots?: ScheduleSlot[] | null
  activeEnrollmentsCount: number
}

export interface CourseDetailDto {
  id: number
  programId: number
  programName?: string | null
  name: string
  level: CourseLevel
  goal?: string | null
  description?: string | null
  status: CourseStatus
  createdAt: string
  updatedAt: string
  classes: ClassSummaryDto[]
}

export interface ClassDto {
  id: number
  courseId: number
  courseName: string
  programId: number
  programName: string
  name: string
  capacity: number
  status: ClassStatus
  mentorId?: number | null
  mentorName?: string | null
  startDate?: string | null
  endDate?: string | null
  schedulePattern?: string | null
  scheduleSlots?: ScheduleSlot[] | null
  activeEnrollmentsCount: number
  sessionsCount: number
  createdAt: string
  updatedAt: string
}

export interface SessionSummaryDto {
  id: number
  classId: number
  sessionDate: string
  startTime: string
  endTime: string
  status: SessionStatus
  meetingLink?: string | null
  recordingLink?: string | null
  notes?: string | null
}

export interface MentorSummaryDto {
  id: number
  fullName: string
  email: string
  phone?: string | null
  avatarUrl?: string | null
}

export interface ClassDetailDto {
  id: number
  courseId: number
  courseName: string
  programId: number
  programName: string
  name: string
  capacity: number
  status: ClassStatus
  mentor?: MentorSummaryDto | null
  startDate?: string | null
  endDate?: string | null
  schedulePattern?: string | null
  scheduleSlots?: ScheduleSlot[] | null
  activeEnrollmentsCount: number
  createdAt: string
  updatedAt: string
  sessions: SessionSummaryDto[]
}

export interface AvailableMentorDto {
  id: number
  fullName: string
  email: string
  phone?: string | null
  avatarUrl?: string | null
  assignedClassesCount: number
}
