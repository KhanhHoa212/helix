import { coordinatorRoutes } from "@/features/coordinator/routes";

/**
 * Who reads the learning monitoring: a coordinator sees every class, a mentor only the classes they teach, Hope School
 * only its students in the classes it may open.
 */
export type MonitoringAudience = "coordinator" | "mentor" | "hopeSchool";

/** Where a monitoring row opens for each reader: a coordinator manages the class, a mentor teaches it, Hope School reads its results. */
export const AUDIENCE_LINKS: Record<
  MonitoringAudience,
  {
    classLearning: (classId: number) => string;
    classStudents: (classId: number) => string;
    grading: string | null;
  }
> = {
  coordinator: {
    classLearning: coordinatorRoutes.class,
    classStudents: coordinatorRoutes.classStudents,
    grading: null,
  },
  mentor: {
    classLearning: (classId) => `/mentor/classes/${classId}?view=results`,
    classStudents: (classId) =>
      `/mentor/classes/${classId}?view=session&tab=students`,
    grading: "/mentor/grading",
  },
  hopeSchool: {
    classLearning: (classId) =>
      `/hope-school-rep/classes/${classId}?view=results`,
    classStudents: (classId) =>
      `/hope-school-rep/classes/${classId}?view=results`,
    grading: null,
  },
};
