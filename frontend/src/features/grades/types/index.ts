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

export type ClassResultCellStatus =
  | "Returned"
  | "Graded"
  | "Submitted"
  | "Missing"
  | "Open";
export type ClassResultFlag =
  | "HighAbsence"
  | "NearAbsenceLimit"
  | "LowScore"
  | "MissingWork";

export interface ClassResultAssignment {
  id: number;
  title: string;
  deadline: string;
  maxScore: number;
  status: string;
}

export interface ClassResultCell {
  assignmentId: number;
  status: ClassResultCellStatus;
  score: number | null;
  submissionId: number | null;
  returned: boolean;
}

export interface ClassResultStudent {
  studentId: number;
  fullName: string;
  cells: ClassResultCell[];
  averagePercent: number | null;
  missingCount: number;
  awaitingGradeCount: number;
  attendance: {
    held: number;
    present: number;
    absent: number;
    notRecorded: number;
    allowedAbsences: number;
    late?: number;
    excused?: number;
  };
  flags: ClassResultFlag[];
  currentLevel?: string | null;
  latestLevel?: string | null;
  levelHolding?: boolean;
}

/** Every current student of a class with work, scores, attendance and follow-up flags. */
export interface ClassResults {
  classId: number;
  className: string;
  assignments: ClassResultAssignment[];
  students: ClassResultStudent[];
  absenceRule: "Course" | "TwentyPercent";
  allowedAbsences: number;
  lowScorePercent: number;
  assignmentsTruncated: boolean;
  totalSessions?: number;
}
