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
  SKILL_AREAS: '/skillareas',
  STUDENT_PROFILE_ME: '/learningprofiles/me',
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
  STUDENT_PROFILE: '/student/profile',
  MENTOR_DASHBOARD: '/mentor/dashboard',
  COORDINATOR_DASHBOARD: '/coordinator/dashboard',
  HOPE_SCHOOL_DASHBOARD: '/hope-school/dashboard',
  ADMIN_DASHBOARD: '/admin/dashboard',
  UNAUTHORIZED: '/unauthorized',
  STUDENTS: '/students',
  MENTORS: '/mentors',
  PROGRAMS: '/programs',
  COURSES: '/courses',
  CLASSES: '/classes',
  ATTENDANCE: '/attendance',
  ASSIGNMENTS: '/assignments',
  REPORTS: '/reports',
} as const

export const ROLES = {
  ADMIN: 'Admin',
  COORDINATOR: 'Coordinator',
  MENTOR: 'Mentor',
  STUDENT: 'Student',
  HOPE_SCHOOL: 'HopeSchoolRepresentative',
} as const

export type RoleType = (typeof ROLES)[keyof typeof ROLES]

