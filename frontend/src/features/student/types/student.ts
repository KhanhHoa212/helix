export type AttendanceStatus = 'Present' | 'Late' | 'Excused' | 'Absent'

export type AssignmentStatus = 'Pending' | 'Submitted' | 'Graded' | 'Overdue'

export type SessionStatus = 'Upcoming' | 'Live' | 'Completed' | 'Cancelled'

export interface SessionMaterial {
  id: string
  title: string
  type: 'pdf' | 'slide' | 'audio' | 'video' | 'doc'
  sizeText: string
  downloadUrl: string
}

export interface StudentCourse {
  id: string
  code: string
  title: string
  level: string
  mentorName: string
  mentorAvatar?: string
  progressPercent: number
  totalSessions: number
  completedSessions: number
  classSchedule: string
  classroom: string
  description: string
  bannerGradient: string
  category: 'Communication' | 'Pronunciation' | 'Grammar' | 'AI Speaking'
  syllabusModules?: {
    moduleNumber: number
    title: string
    sessionCount: number
    keyTopics: string[]
  }[]
}

export interface StudentSession {
  id: string
  courseId: string
  courseTitle: string
  sessionNumber: number
  title: string
  scheduledAt: string // ISO string or readable date
  durationMinutes: number
  mentorName: string
  meetingUrl: string
  status: SessionStatus
  materials: SessionMaterial[]
  attendanceStatus?: AttendanceStatus
  notes?: string
  assignmentId?: string
  assignmentTitle?: string
  assignmentStatus?: AssignmentStatus
}

export interface AssignmentSubmission {
  id: number
  updatedAt: string
  submittedAt: string
  fileName?: string
  fileSize?: string
  fileUrl?: string
  textAnswer?: string
  resubmitAllowed: boolean
  resubmitCount: number
}

export interface AssignmentSubmissionUpdate {
  id: number
  updatedAt: string
  submittedAt: string
  fileName?: string
  textAnswer: string
  resubmitAllowed: boolean
  resubmitCount: number
}

export interface StudentAssignment {
  id: string
  courseId: string
  courseTitle: string
  sessionId?: string
  sessionTitle?: string
  referenceMaterialTitle?: string
  referenceMaterialUrl?: string
  referenceMaterialType?: 'pdf' | 'slide' | 'audio' | 'video' | 'doc'
  title: string
  description: string
  deadline: string // ISO string
  maxScore: number
  allowResubmission?: boolean
  maxResubmissionCount?: number
  status: AssignmentStatus
  score?: number
  feedback?: {
    mentorName: string
    mentorAvatar?: string
    comment: string
    strengths: string[]
    improvements: string[]
    gradedAt: string
  }
  submission?: AssignmentSubmission
}

export interface StudentProgressSummary {
  attendanceRate: number // e.g. 95%
  averageScore: number // e.g. 8.8 / 10
  completedSessions: number
  totalSessions: number
  completedAssignments: number
  totalAssignments: number
  streakDays: number
  skillsBreakdown: {
    skill: string
    score: number // 0-100
    level: string
  }[]
}
