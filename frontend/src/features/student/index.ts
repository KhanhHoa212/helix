/**
 * Student feature module (Member 4 - Sơn)
 *
 * Domain: Student Experience — Dashboard, Courses, Sessions, Assignments, Grades, Progress
 */

export { default as StudentDashboardPage } from './pages/StudentDashboardPage'
export { LearningProfileWizard } from './pages/LearningProfileWizard'
export { useSkillAreas, useLearningLevels, useDeviceOptions, useScheduleOptions } from './hooks/useProfileLookups'
export type { SkillArea, LookupOption, LearningLevelOption, ScheduleOption } from './types/lookups'
export * from './types/student'
export * from './data/studentMockData'
export * from './components'
export * from './pages'
export * from './api/studentApi'

