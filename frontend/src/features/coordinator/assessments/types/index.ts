export type AssessmentPurpose = 'Placement' | 'ClassTest' | 'Practice'
export type AssessmentStatus = 'Draft' | 'Published' | 'Archived'
export type QuestionType = 'SingleChoice' | 'MultipleChoice'
export type QuestionVisibility = 'PlacementOnly' | 'ClassOnly' | 'Public' | 'Private'
export type CourseLevel = 'Beginner' | 'Elementary' | 'Intermediate'
export type BankType = 'Placement' | 'Class' | 'Practice'
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

export const CEFR_LABEL: Record<CefrLevel, string> = {
  A1: 'A1 · Mới bắt đầu',
  A2: 'A2 · Sơ cấp',
  B1: 'B1 · Trung cấp',
  B2: 'B2 · Trung cao cấp',
  C1: 'C1 · Cao cấp',
  C2: 'C2 · Thành thạo',
}

export const CEFR_DESCRIPTION: Record<CefrLevel, string> = {
  A1: 'Hiểu và dùng được các mẫu câu đơn giản hằng ngày.',
  A2: 'Giao tiếp được trong các tình huống quen thuộc, đơn giản.',
  B1: 'Xử lý được hầu hết tình huống thường gặp, trình bày ý kiến cơ bản.',
  B2: 'Giao tiếp trôi chảy, hiểu ý chính của văn bản phức tạp.',
  C1: 'Dùng tiếng Anh linh hoạt trong học tập và công việc.',
  C2: 'Gần như thành thạo như người bản ngữ.',
}

export interface BankDto {
  id: number
  name: string
  type: BankType
  classId: number | null
  programId: number | null
  isLocked: boolean
}

export interface AdminAssessmentDto {
  id: number
  title: string
  purpose: AssessmentPurpose
  status: AssessmentStatus
  bankId: number
  classId: number | null
  timeLimitMinutes: number
  maxAttempts: number
  questionCount: number
  createdAt: string
  updatedAt: string
}

export interface AdminOptionDto {
  id: number
  content: string
  order: number
}

export interface AdminQuestionDto {
  questionId: number
  skillAreaId: number
  level: CourseLevel
  type: QuestionType
  content: string
  points: number
  order: number
  options: AdminOptionDto[]
}

export interface AssessmentDetailDto {
  id: number
  title: string
  description: string | null
  purpose: AssessmentPurpose
  status: AssessmentStatus
  bankId: number
  classId: number | null
  timeLimitMinutes: number
  maxAttempts: number
  elementaryThreshold: number
  intermediateThreshold: number
  deadline: string | null
  updatedAt: string
  questions: AdminQuestionDto[]
}

export interface SkillAreaDto {
  id: number
  name: string
}

export interface LatestResultDto {
  attemptId: number
  assessmentId: number
  totalScore: number
  maxScore: number
  percent: number
  suggestedLevel: CourseLevel
  cefrLevel: CefrLevel
  skillScores: Record<string, { earned: number; max: number; percent: number }>
  answersRevealed: boolean
}

export interface PlacementOverviewRow {
  studentId: number
  fullName: string
  email: string
  percent: number
  suggestedLevel: CourseLevel
  cefrLevel: CefrLevel
  testedAt: string
}

export interface PlacementOverviewSummary {
  testedCount: number
  beginnerCount: number
  elementaryCount: number
  intermediateCount: number
  averagePercent: number
}

export interface PlacementOverviewResponse {
  items: PlacementOverviewRow[]
  summary: PlacementOverviewSummary
  pageNumber: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export interface PlacementHistoryItem {
  attemptId: number
  assessmentId: number
  assessmentTitle: string
  totalScore: number
  maxScore: number
  percent: number
  suggestedLevel: string
  cefrLevel: string
  testedAt: string
}
