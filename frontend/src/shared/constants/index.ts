export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    REFRESH: '/auth/refresh',
  },
  USERS: '/users',
  STUDENTS: '/students',
  MENTORS: '/mentors',
  PROGRAMS: '/programs',
  COURSES: '/courses',
  CLASSES: '/classes',
  ATTENDANCE: '/attendance',
  ASSIGNMENTS: '/assignments',
  REPORTS: '/reports',
} as const

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  DASHBOARD: '/dashboard',
  STUDENT_DASHBOARD: '/student/dashboard',
  MENTOR_DASHBOARD: '/mentor/dashboard',
  MENTOR_SESSIONS: '/mentor/sessions',
  MENTOR_ASSIGNMENTS: '/mentor/assignments',
  COORDINATOR_DASHBOARD: '/coordinator/dashboard',
  COORDINATOR_SESSIONS: '/coordinator/sessions',
  HOPE_SCHOOL_DASHBOARD: '/hope-school/dashboard',
  ADMIN_DASHBOARD: '/admin/dashboard',
  ADMIN_USERS: '/admin/users',
  UNAUTHORIZED: '/unauthorized',
  STUDENTS: '/students',
  MENTORS: '/mentors',
  PROGRAMS: '/programs',
  COURSES: '/courses',
  CLASSES: '/classes',
  ATTENDANCE: '/attendance',
  ASSIGNMENTS: '/assignments',
  REPORTS: '/reports',
  COORDINATOR_PROGRAMS: '/coordinator/programs',
  COORDINATOR_PROGRAM_DETAIL: '/coordinator/programs/:programId',
  COORDINATOR_COURSES: '/coordinator/courses',
  COORDINATOR_CLASSES: '/coordinator/classes',
  COORDINATOR_COURSE_DETAIL: '/coordinator/programs/:programId/courses/:courseId',
} as const

export const ROLES = {
  ADMIN: 'Admin',
  COORDINATOR: 'Coordinator',
  MENTOR: 'Mentor',
  STUDENT: 'Student',
  HOPE_SCHOOL: 'HopeSchoolRepresentative',
} as const

export type RoleType = (typeof ROLES)[keyof typeof ROLES]

