export type AssessmentPurpose = 'Placement' | 'ClassTest' | 'Practice'
export type AssessmentStatus = 'Draft' | 'Published' | 'Archived'
export type AttemptStatus = 'InProgress' | 'Submitted' | 'Graded' | 'Expired'
export type QuestionType = 'SingleChoice' | 'MultipleChoice'
export type CourseLevel = 'Beginner' | 'Elementary' | 'Intermediate'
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

export interface ActiveAssessment {
  id: number
  title: string
  purpose: AssessmentPurpose
  status: AssessmentStatus
  bankId: number
  classId: number | null
  timeLimitMinutes: number
  maxAttempts: number
  questionCount: number
  isStaged: boolean
  createdAt: string
  studentAttemptId?: number | null
  studentAttemptStatus?: AttemptStatus | null
}

export interface AssessmentOption {
  id: number
  content: string
  order: number
}

export interface AttemptQuestion {
  questionId: number
  skillAreaId: number
  type: QuestionType
  content: string
  points: number
  order: number
  hasAudio: boolean
  allowedPlays: number
  options: AssessmentOption[]
  selectedOptionIds: number[]
}

export interface StartAttemptResult {
  attemptId: number
  attemptNumber: number
  startedAt: string
  expiresAt: string
}

export interface SkillScore {
  earned: number
  max: number
  percent: number
}

export interface AttemptResult {
  attemptId: number
  assessmentId: number
  totalScore: number
  maxScore: number
  percent: number
  suggestedLevel: CourseLevel
  cefrLevel: CefrLevel
  skillScores: Record<string, SkillScore>
  answersRevealed: boolean
}

export interface SkillArea {
  id: number
  name: string
}

export interface AttemptStage {
  attemptId: number
  assessmentId: number
  stage: number
  isLastStage: boolean
  totalStages: number
  questions: AttemptQuestion[]
}

export interface SubmitStageResult {
  isComplete: boolean
  nextStage: AttemptStage | null
  result: AttemptResult | null
}

export interface QuestionAudio {
  url: string
  allowedPlays: number
  expiresInMinutes: number
}
