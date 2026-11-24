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
