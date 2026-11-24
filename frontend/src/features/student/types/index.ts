export interface LearningProfile {
  id: number;
  studentId: number;
  learningGoals?: string | null;
  /** JSON array of skill area ids. */
  targetSkills?: string | null;
}

export type LearningProfileInput = Omit<LearningProfile, "id" | "studentId">;

export interface LearningProfileUpdateResult {
  profileId: number;
}
