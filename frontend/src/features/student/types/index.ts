export interface LearningProfile {
  id: number;
  studentId: number;
  preferredSchedule: string;
  learningGoals?: string | null;
  selfAssessedLevel?: string | null;
  targetSkills?: string | null;
  deviceAvailability?: string | null;
  isCompleted: boolean;
}

export type LearningProfileInput = Omit<
  LearningProfile,
  "id" | "studentId" | "isCompleted"
>;

export interface LearningProfileUpdateResult {
  profileId: number;
  isCompleted: boolean;
}
