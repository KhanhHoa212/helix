export type AssessmentPurpose = 'Placement' | 'ClassTest' | 'Practice'
export type AssessmentStatus = 'Draft' | 'Published' | 'Archived'
export type AttemptStatus = 'InProgress' | 'Submitted' | 'Graded' | 'Expired'
export type QuestionType = 'SingleChoice' | 'MultipleChoice'
export type CourseLevel = 'Beginner' | 'Elementary' | 'Intermediate'
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

export const CEFR_LABEL: Record<CefrLevel, string> = {
  A1: 'A1 · Beginner',
  A2: 'A2 · Elementary',
  B1: 'B1 · Intermediate',
  B2: 'B2 · Upper-Intermediate',
  C1: 'C1 · Advanced',
  C2: 'C2 · Proficient',
}

export const CEFR_DESCRIPTION: Record<CefrLevel, string> = {
  A1: 'Can understand and use familiar everyday expressions and very basic phrases.',
  A2: 'Can communicate in simple and routine tasks on familiar topics.',
  B1: 'Can deal with most situations likely to arise and express opinions.',
  B2: 'Can interact with a degree of fluency and understand complex text.',
  C1: 'Can use language flexibly and effectively for social, academic and professional purposes.',
  C2: 'Can understand virtually everything heard or read with native-like ease.',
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
