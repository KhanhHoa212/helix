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

export interface LatestResultDto {
  attemptId: number;
  assessmentId: number;
  totalScore: number;
  maxScore: number;
  percent: number;
  suggestedLevel: CourseLevel;
  cefrLevel: CefrLevel;
  skillScores: Record<string, { earned: number; max: number; percent: number }>;
  answersRevealed: boolean;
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
  suggestedLevel: CourseLevel | null;
  cefrLevel: CefrLevel | null;
  testedAt: string | null;
  skillScores?:
    | string
    | Record<string, { earned: number; max: number; percent: number }>
    | null;
  hasResult: boolean;
  totalScore: number | null;
  maxScore: number | null;
  startedAt: string | null;
  isAdaptive?: boolean;
  estimatedCefr?: string | null;
  estimationStatus?: string | null;
}

export interface PlacementOverviewSummary {
  totalStudents: number;
  notStartedCount: number;
  inProgressCount: number;
  completedCount: number;
  expiredCount: number;
  beginnerCount: number;
  elementaryCount: number;
  intermediateCount: number;
  averagePercent: number | null;
  resultCount: number;
  adaptiveResultCount?: number;
}

export interface PlacementOverviewResponse {
  items: PlacementOverviewRow[];
  summary: PlacementOverviewSummary;
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
}

export interface PlacementHistoryItem {
  attemptId: number;
  assessmentId: number;
  assessmentTitle: string;
  totalScore: number;
  maxScore: number;
  percent: number;
  suggestedLevel: string;
  cefrLevel: string;
  testedAt: string;
}

export * from "./catalog";
