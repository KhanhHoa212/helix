export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    REFRESH: '/auth/refresh',
  },
  USERS: '/users',
  AUDIT_LOGS: '/auditlogs',
  STUDENTS: '/students',
  MENTORS: '/mentors',
  PROGRAMS: '/programs',
  COURSES: '/courses',
  CLASSES: '/classes',
  ATTENDANCE: '/attendance',
  ASSIGNMENTS: '/assignments',
  REPORTS: '/reports',
  SKILL_AREAS: '/skillareas',
  STUDENT_PROFILE_ME: '/learningprofiles/me',
  ASSESSMENTS: '/assessments',
  LOOKUPS: {
    LEARNING_LEVELS: '/lookups/learning-levels',
    DEVICE_OPTIONS: '/lookups/device-options',
    SCHEDULE_OPTIONS: '/lookups/schedule-options',
  },
} as const

export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  DASHBOARD: '/dashboard',
  STUDENT_DASHBOARD: '/student/dashboard',
  STUDENT_PLACEMENT: '/student/placement',
  LEARNING_PROFILE: '/student/learning-profile',
  MENTOR_DASHBOARD: '/mentor/dashboard',
  MENTOR_SESSIONS: '/mentor/sessions',
  MENTOR_ASSIGNMENTS: '/mentor/assignments',
  COORDINATOR_DASHBOARD: '/coordinator/dashboard',
  COORDINATOR_SESSIONS: '/coordinator/sessions',
  HOPE_SCHOOL_DASHBOARD: '/hope-school/dashboard',
  ADMIN_DASHBOARD: '/admin/dashboard',
  ADMIN_USERS: '/admin/users',
  ADMIN_AUDIT_LOGS: '/admin/audit-logs',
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
  COORDINATOR_ASSESSMENTS: '/coordinator/assessments',
  COORDINATOR_PLACEMENT_RESULTS: '/coordinator/assessments/results',
  COORDINATOR_COURSES: '/coordinator/courses',
  COORDINATOR_CLASSES: '/coordinator/classes',
} as const

export const ROLES = {
  ADMIN: 'Admin',
  COORDINATOR: 'Coordinator',
  MENTOR: 'Mentor',
  STUDENT: 'Student',
  HOPE_SCHOOL: 'HopeSchoolRepresentative',
} as const

export type RoleType = (typeof ROLES)[keyof typeof ROLES]

