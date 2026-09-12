/**
 * Coordinator feature
 *
 * Domain: Coordinator role — student approvals, mentor allocations, programs, classes, reports
 */

export { default as CoordinatorDashboardPage } from './pages/CoordinatorDashboardPage'
export { default as SessionManagementPage } from './sessions/pages/SessionManagementPage'
export * from './pages/ProgramsManagementPage'
export * from './pages/ProgramDetailPage'
export * from './pages/CoursesManagementPage'
export * from './pages/CourseDetailPage'
export * from './pages/ClassesManagementPage'
export * from './components/AssignMentorModal'
export * from './api/coordinatorApi'
export * from './types'
