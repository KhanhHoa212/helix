export interface LookupOption {
  value: string;
  label: string;
}

export interface LearningLevelOption extends LookupOption {
  description: string;
  courseLevel: string;
}

export interface ScheduleOption extends LookupOption {
  days: string[];
  timeSlot: string;
}

export interface SkillArea {
  id: number;
  name: string;
}

export interface ClassLookupItem {
  id: number;
  name: string;
  courseName: string;
  programName: string;
  mentorName?: string | null;
  capacity: number;
  activeEnrollmentsCount: number;
  status: string;
}
