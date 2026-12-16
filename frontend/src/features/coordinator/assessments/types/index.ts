export type AssessmentPurpose = "Placement" | "ClassTest" | "Practice";
export type AssessmentStatus = "Draft" | "Published" | "Archived";
export type QuestionType = "SingleChoice" | "MultipleChoice";
export type QuestionVisibility =
  | "PlacementOnly"
  | "ClassOnly"
  | "Public"
  | "Private";
export type PlacementProgressStatus =
  | "NotStarted"
  | "InProgress"
  | "Completed"
  | "Expired";
export type CourseLevel = "Beginner" | "Elementary" | "Intermediate";
export type BankType = "Placement" | "Class" | "Practice";
export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export interface BankDto {
  id: number;
  name: string;
  type: BankType;
  classId: number | null;
  programId: number | null;
  isLocked: boolean;
  questionCount?: number;
}

export interface AdminAssessmentDto {
  id: number;
  title: string;
  purpose: AssessmentPurpose;
  status: AssessmentStatus;
  bankId: number;
  classId: number | null;
  programId?: number | null;
  programName?: string | null;
  timeLimitMinutes: number;
  maxAttempts: number;
  questionCount: number;
  isStaged: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOptionDto {
  id: number;
  content: string;
  order: number;
  isCorrect?: boolean | null;
}

export interface AdminQuestionDto {
  updatedAt: string;
  questionId: number;
  skillAreaId: number;
  level: CourseLevel;
  type: QuestionType;
  content: string;
  points: number;
  order: number;
  stage: number;
  hasAudio: boolean;
  audioStorageKey?: string | null;
  audioTranscript: string | null;
  allowedPlays: number;
  options: AdminOptionDto[];
}

export interface AssessmentDetailDto {
  id: number;
  title: string;
  description: string | null;
  purpose: AssessmentPurpose;
  status: AssessmentStatus;
  bankId: number;
  classId: number | null;
  programId?: number | null;
  programName?: string | null;
  timeLimitMinutes: number;
  maxAttempts: number;
  elementaryThreshold: number;
  intermediateThreshold: number;
  isStaged: boolean;
  branchThreshold: number;
  deadline: string | null;
  updatedAt: string;
  questions: AdminQuestionDto[];
}

export interface SkillAreaDto {
  id: number;
  name: string;
}

export interface PlacementOverviewRow {
  studentId: number;
  fullName: string;
  email: string;
  status: PlacementProgressStatus;
  attemptId: number | null;
  assessmentId: number | null;
  assessmentTitle: string | null;
  percent: number | null;
  testedAt: string | null;
  skillScores?:
    | string
    | Record<string, { earned: number; max: number; percent: number }>
    | null;
  hasResult: boolean;
  totalScore: number | null;
  maxScore: number | null;
  startedAt: string | null;
  estimatedCefr?: string | null;
  estimationStatus?: string | null;
  /** The level now by the shared rule, which looks at earlier tests too. estimatedCefr stays what the latest test alone said. */
  currentCefr?: string | null;
  /** True while a lower latest result waits for a second one before the level comes down. */
  levelHolding?: boolean;
}

export interface PlacementOverviewSummary {
  totalStudents: number;
  notStartedCount: number;
  inProgressCount: number;
  completedCount: number;
  expiredCount: number;
  resultCount: number;
}

export interface PlacementOverviewResponse {
  items: PlacementOverviewRow[];
  summary: PlacementOverviewSummary;
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  /** Students in scope at each level, by their latest result. Counted over the whole scope, not the page. */
  cefrCounts?: Array<{ level: string; count: number }> | null;
}

export * from "./catalog";
