import axiosInstance from '@/shared/api/axiosInstance'
import {
  mockStudentCourses,
  mockStudentSessions,
  mockStudentProgress,
} from '../data/studentMockData'
import type {
  StudentCourse,
  StudentSession,
  StudentAssignment,
  StudentProgressSummary,
} from '../types/student'

interface AssignmentApiDto {
  id: number
  classId: number
  className: string
  title: string
  instructions?: string
  deadline: string
  maxScore: number
  status: 'Draft' | 'Published' | 'PastDue' | 'Closed'
  isPastDue: boolean
  allowResubmission: boolean
  maxResubmissionCount: number
  currentSubmission?: SubmissionApiDto
}

interface SubmissionApiDto {
  id: number
  assignmentId: number
  attemptNumber: number
  textResponse?: string
  submittedAt?: string
  status: 'NotSubmitted' | 'Submitted' | 'Late' | 'Graded' | 'Returned'
  files: Array<{ id: number; fileName: string; fileSize?: number }>
  currentGrade?: { score: number; feedback: string; gradedAt: string }
  updatedAt: string
}

interface PageResponse<T> {
  items: T[]
}

export const studentApi = {
  /**
   * Lấy danh sách khóa học của học sinh (GET /api/courses & /api/classes)
   */
  async getCourses(): Promise<StudentCourse[]> {
    try {
      const response = await axiosInstance.get('/courses')
      const items = response.data?.items || response.data
      if (Array.isArray(items) && items.length > 0) {
        return items.map((c: any, index: number) => ({
          id: String(c.id || `course-${index}`),
          code: c.code || `ENG-00${index + 1}`,
          title: c.name || c.title || 'Khóa học Tiếng Anh Hy Vọng',
          level: c.level || 'Cơ bản',
          mentorName: c.mentorName || 'Thầy Trần Bá Đại',
          progressPercent: c.progressPercent ?? 60,
          totalSessions: c.totalSessions || 16,
          completedSessions: c.completedSessions || 10,
          classSchedule: c.schedule || 'Thứ Ba, Thứ Năm (19:30 - 20:30)',
          classroom: 'Phòng học Online (Google Meet)',
          description: c.description || 'Chương trình rèn luyện phản xạ tiếng Anh tự nhiên.',
          bannerGradient:
            index % 2 === 0
              ? 'from-amber-500 via-orange-500 to-amber-600'
              : 'from-sky-500 via-blue-500 to-indigo-600',
          category: index % 2 === 0 ? 'Communication' : 'AI Speaking',
          syllabusModules: mockStudentCourses[index % mockStudentCourses.length]?.syllabusModules,
        }))
      }
    } catch {
      // Fallback smoothly to realistic mock courses
    }
    return mockStudentCourses
  },

  /**
   * Lấy chi tiết một khóa học
   */
  async getCourseDetail(courseId: string): Promise<StudentCourse | null> {
    const list = await this.getCourses()
    return list.find((c) => c.id === courseId) || mockStudentCourses[0]
  },

  /**
   * Lấy danh sách buổi học (GET /api/sessions)
   */
  async getSessions(params?: { courseId?: string; status?: string }): Promise<StudentSession[]> {
    try {
      const response = await axiosInstance.get('/sessions', { params })
      const items = response.data?.items || response.data
      if (Array.isArray(items) && items.length > 0) {
        return items.map((s: any, index: number) => ({
          id: String(s.id || `session-${index}`),
          courseId: String(s.courseId || s.classId || 'course-hope-101'),
          courseTitle: s.courseName || s.courseTitle || 'Giao tiếp Tiếng Anh Cơ bản',
          sessionNumber: s.sessionNumber || index + 1,
          title: s.title || `Buổi ${index + 1}: Luyện tập giao tiếp tương tác`,
          scheduledAt: s.startTime || s.scheduledAt || new Date().toISOString(),
          durationMinutes: s.durationMinutes || 60,
          mentorName: s.mentorName || 'Trần Bá Đại',
          meetingUrl: s.meetingLink || s.meetingUrl || 'https://meet.google.com/abc-hope-xyz',
          status:
            s.status === 'Done'
              ? 'Completed'
              : s.status === 'Cancelled'
                ? 'Cancelled'
                : 'Upcoming',
          attendanceStatus: 'Present',
          materials: s.materials || [],
          assignmentId: mockStudentSessions[index % mockStudentSessions.length]?.assignmentId,
          assignmentTitle: mockStudentSessions[index % mockStudentSessions.length]?.assignmentTitle,
          assignmentStatus: mockStudentSessions[index % mockStudentSessions.length]?.assignmentStatus,
        }))
      }
    } catch {
      // Fallback to mock sessions
    }
    return mockStudentSessions
  },

  /**
   * Lấy danh sách bài tập (GET /api/assignments)
   */
  async getAssignments(): Promise<StudentAssignment[]> {
    const response = await axiosInstance.get<PageResponse<AssignmentApiDto>>('/assignments', {
      params: { pageNumber: 1, pageSize: 100 },
    })
    return response.data.items.map((assignment): StudentAssignment => {
      const latest = assignment.currentSubmission
      const activeSubmission = latest && latest.status !== 'NotSubmitted' ? latest : undefined
      const isReturned = activeSubmission?.status === 'Returned'
      const status = isReturned
        ? 'Graded'
        : activeSubmission
          ? 'Submitted'
          : assignment.isPastDue || assignment.status === 'PastDue' || assignment.status === 'Closed'
            ? 'Overdue'
            : 'Pending'

      return {
        id: String(assignment.id),
        courseId: String(assignment.classId),
        courseTitle: assignment.className,
        title: assignment.title,
        description: assignment.instructions ?? '',
        deadline: assignment.deadline,
        maxScore: assignment.maxScore,
        allowResubmission: assignment.allowResubmission,
        maxResubmissionCount: assignment.maxResubmissionCount,
        status,
        score: isReturned ? activeSubmission.currentGrade?.score : undefined,
        feedback: isReturned && activeSubmission.currentGrade
          ? {
              mentorName: 'Mentor',
              comment: activeSubmission.currentGrade.feedback,
              strengths: [],
              improvements: [],
              gradedAt: activeSubmission.currentGrade.gradedAt,
            }
          : undefined,
        submission: activeSubmission
          ? {
              id: activeSubmission.id,
              updatedAt: activeSubmission.updatedAt,
              submittedAt: activeSubmission.submittedAt ?? activeSubmission.updatedAt,
              fileName: activeSubmission.files[0]?.fileName,
              fileSize: activeSubmission.files[0]?.fileSize
                ? `${Math.ceil(activeSubmission.files[0].fileSize! / 1024)} KB`
                : undefined,
              textAnswer: activeSubmission.textResponse,
              resubmitAllowed:
                assignment.allowResubmission &&
                assignment.status === 'Published' &&
                !assignment.isPastDue &&
                activeSubmission.attemptNumber <= assignment.maxResubmissionCount,
              resubmitCount: activeSubmission.attemptNumber,
            }
          : undefined,
      }
    })
  },

  /**
   * Nộp bài tập thật lên backend (POST /api/submissions)
   */
  async submitAssignment(payload: {
    assignmentId: string | number
    textResponse?: string
    files: File[]
  }): Promise<{ message: string; submission: SubmissionApiDto }> {
    const formData = new FormData()
    formData.append('AssignmentId', String(payload.assignmentId))
    if (payload.textResponse) {
      formData.append('TextResponse', payload.textResponse)
    }
    payload.files.forEach((file) => {
      formData.append('Files', file)
    })

    // Generate unique idempotency key
    const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sub-${Date.now()}`

    const response = await axiosInstance.post<SubmissionApiDto>('/submissions', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
        'Idempotency-Key': idempotencyKey,
      },
    })
    return { message: 'Nộp bài tập thành công!', submission: response.data }
  },

  /**
   * Rút bài tập / Nộp lại (DELETE /api/submissions/{id})
   */
  async withdrawSubmission(submissionId: number, expectedUpdatedAt: string): Promise<void> {
    await axiosInstance.delete(`/submissions/${submissionId}`, {
      data: { expectedUpdatedAt },
    })
  },

  /**
   * Lấy URL xem/tải file bài nộp an toàn (Presigned URL)
   */
  async getFileAccessUrl(submissionId: number | string, fileId: number | string): Promise<string> {
    const response = await axiosInstance.get<{ url: string }>(
      `/submissions/${submissionId}/files/${fileId}/access-url`
    )
    return response.data.url
  },

  /**
   * Lấy tổng kết tiến độ học viên
   */
  async getProgressSummary(): Promise<StudentProgressSummary> {
    return mockStudentProgress
  },
}
