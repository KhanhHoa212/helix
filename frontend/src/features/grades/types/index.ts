export interface Grade {
  id: number;
  submissionId: number;
  score: number;
  feedback: string;
  isCurrent: boolean;
  changeReason?: string | null;
  gradedBy: number;
  gradedAt: string;
}

export interface GradeInput {
  score: number;
  feedback: string;
  changeReason?: string | null;
  expectedSubmissionUpdatedAt: string;
}
