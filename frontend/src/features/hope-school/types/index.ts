export interface HopeSchoolSummary {
  totalStudentsImported: number;
  activeStudentsCount: number;
  pendingStudentsCount: number;
  assignedStudentsCount: number;
  unassignedStudentsCount: number;
  totalBatchesSubmitted: number;
  pendingBatchesCount: number;
  approvedBatchesCount: number;
  rejectedBatchesCount: number;
  totalClassesCount?: number;
}

export interface HopeSchoolStudentTracking {
  studentId: number;
  fullName: string;
  email: string;
  phone: string | null;
  accountStatus: string;
  importBatchId: number;
  importedAt: string;
  assignedClassId: number | null;
  className: string | null;
  courseId: number | null;
  courseName: string | null;
  programId: number | null;
  programName: string | null;
  enrolledAt: string | null;
}

export interface HopeSchoolStudentsTrackingParams {
  searchTerm?: string;
  placementStatus?: string;
  programId?: number;
  courseId?: number;
  pageNumber?: number;
  pageSize?: number;
}

export interface HopeSchoolProgramsParams {
  searchTerm?: string;
  status?: string;
  hasEnrolledStudents?: boolean;
  sortBy?: string;
  pageNumber?: number;
  pageSize?: number;
}

export interface HopeSchoolProgramCourse {
  id: number;
  name: string;
  level: string;
  classCount: number;
  enrolledStudents: number;
}

export interface HopeSchoolProgram {
  id: number;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  endDate: string | null;
  courseCount: number;
  classCount: number;
  hopeSchoolStudentsEnrolled: number;
  courses: HopeSchoolProgramCourse[];
}
