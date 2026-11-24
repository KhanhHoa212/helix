export interface SourceRegion {
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export type QuestionKind =
  | "SingleChoice"
  | "MultipleChoice"
  | "TrueFalse"
  | "ShortAnswer"
  | "Essay"
  | "FillBlank";
export interface ExerciseOption {
  id: string;
  text: string;
}
export interface ExerciseAudio {
  storageKey: string;
  fileName: string;
}
export interface ExerciseQuestion {
  id: string;
  kind: QuestionKind;
  prompt: string;
  context: string;
  options: ExerciseOption[];
  acceptedAnswers: string[];
  points: number;
  sourcePage: number;
  reviewed: boolean;
  image: SourceRegion | null;
  explanation: string | null;
  sourceAnswerEvidence?: string | null;
  audio?: ExerciseAudio | null;
  /** "source" = key quoted from the file, "ai" = suggested by AI, null = no key. Mentor-only. */
  answerOrigin?: "source" | "ai" | null;
}
export interface ExerciseDraft {
  questions: ExerciseQuestion[];
  reviewedPages: number[];
  coverageNotes: string;
  extractedBatches?: number | null;
  /** Legacy language of AI feedback; the UI no longer sets it and everything is Vietnamese. */
  aiFeedbackLanguage?: AiFeedbackLanguage | null;
}
export type AiFeedbackLanguage = "vi" | "en";
export interface ExerciseImportResult {
  updatedAt: string;
  totalBatches: number;
  sectionCount: number;
}
export interface ExerciseExtractionProgress {
  status: string;
  completedBatches: number;
  totalBatches: number;
  questionCount: number;
  needsReviewCount: number;
  updatedAt: string;
}
export interface SourcePage {
  number: number;
  text: string;
  method: string;
  warnings: string[];
  imageUrl: string;
}
export interface ExerciseReview {
  assignmentId: number;
  title: string;
  maxScore: number;
  assignmentStatus: string;
  configured: boolean;
  status: string;
  failure: string | null;
  sourceName: string | null;
  sourceUrl?: string | null;
  sourceSha256: string | null;
  updatedAt: string | null;
  assignmentUpdatedAt?: string | null;
  hasSubmissions?: boolean;
  pages: SourcePage[];
  draft: ExerciseDraft;
}
export interface ExerciseAnswer {
  questionId: string;
  value: string;
}
export interface StudentQuestion {
  id: string;
  kind: QuestionKind;
  prompt: string;
  context: string;
  options: ExerciseOption[];
  points: number;
  hasImage: boolean;
  hasAudio?: boolean;
  acceptedAnswers?: string[];
  explanation?: string | null;
}
export interface StudentExercise {
  assignmentId: number;
  title: string;
  instructions: string | null;
  deadline: string;
  acceptingAnswers: boolean;
  questions: StudentQuestion[];
  imageUrls: Record<string, string>;
  answers: ExerciseAnswer[];
  draftUpdatedAt: string | null;
  submissionId: number | null;
  submissionStatus: string | null;
  submissionUpdatedAt: string | null;
  serverNow: string;
  canWithdraw: boolean;
  showScoreImmediately?: boolean;
  showFeedbackImmediately?: boolean;
}

export * from "./aiFeedback";
