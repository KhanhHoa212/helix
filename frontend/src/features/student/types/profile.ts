export interface LearningProfile {
  id: number;
  studentId: number;
  preferredSchedule: string; // JSON string
  learningGoals: string | null;
  selfAssessedLevel: string | null;
  isCompleted: boolean;
}

export interface UpdateProfileRequest {
  preferredSchedule: string;
  learningGoals: string | null;
  selfAssessedLevel: string | null;
}
