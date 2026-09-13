export interface LearningProfile {
  id: number;
  studentId: number;
  preferredSchedule: string; // JSON string
  learningGoals: string | null;
  selfAssessedLevel: string | null;
  targetSkills: string | null; // JSON string
  deviceAvailability: string | null; // JSON string
  isCompleted: boolean;
}

export interface UpdateProfileRequest {
  preferredSchedule: string;
  learningGoals: string | null;
  selfAssessedLevel: string | null;
  targetSkills: string | null;
  deviceAvailability: string | null;
}
