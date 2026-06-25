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
} as const
