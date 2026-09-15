export type AssessmentPurpose = 'Placement' | 'ClassTest' | 'Practice'
export type AssessmentStatus = 'Draft' | 'Published' | 'Archived'
export type QuestionType = 'SingleChoice' | 'MultipleChoice'
export type CourseLevel = 'Beginner' | 'Elementary' | 'Intermediate'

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
  createdAt: string
}

export interface PlacementOption {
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
  options: PlacementOption[]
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
  skillScores: Record<string, SkillScore>
  answersRevealed: boolean
}
