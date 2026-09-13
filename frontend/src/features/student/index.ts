/**
 * Student feature
 *
 * Domain: Student role — courses, sessions, assignments, grades, AI coach
 */

export { default as StudentDashboardPage } from './pages/StudentDashboardPage'
export { LearningProfileWizard } from './pages/LearningProfileWizard'
export { useSkillAreas, useLearningLevels, useDeviceOptions, useScheduleOptions } from './hooks/useProfileLookups'
export type { SkillArea, LookupOption, LearningLevelOption, ScheduleOption } from './types/lookups'
