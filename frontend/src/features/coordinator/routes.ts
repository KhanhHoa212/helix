export type AcademicRouteBase = "/coordinator" | "/admin/academic";

export const buildAcademicRoutes = (base: AcademicRouteBase) =>
  ({
    base,
    programs: `${base}/programs`,
    program: (programId: number | string) => `${base}/programs/${programId}`,
    programCourses: (programId: number | string) =>
      `${base}/programs/${programId}#courses`,
    courses: `${base}/courses`,
    course: (courseId: number | string) => `${base}/courses/${courseId}`,
    courseClasses: (courseId: number | string) =>
      `${base}/courses/${courseId}#classes`,
    classes: `${base}/classes`,
    class: (classId: number | string) => `${base}/classes/${classId}`,
    classSettings: (classId: number | string) =>
      `${base}/classes/${classId}/settings`,
    classSetup: (classId: number | string) =>
      `${base}/classes/${classId}/settings`,
    classStudents: (classId: number | string) =>
      `${base}/classes/${classId}/students`,
    classSessions: (classId: number | string) =>
      `${base}/classes/${classId}/sessions`,
    classSchedule: (classId: number | string) =>
      `${base}/classes/${classId}/schedule`,
    classMentor: (classId: number | string) =>
      `${base}/classes/${classId}/mentor`,
    enrollment: `${base}/enrollment`,
    importReviews:
      base === "/admin/academic"
        ? "/admin/import-reviews"
        : "/coordinator/import-reviews",
  }) as const;

export type AcademicRoutes = ReturnType<typeof buildAcademicRoutes>;

// Preserved for coordinator overview/monitoring/assessments
export const coordinatorRoutes = {
  ...buildAcademicRoutes("/coordinator"),
  overview: "/coordinator",
  monitoring: "/coordinator/monitoring",
  monitoringTab: (tab: "tasks" | "operations" | "learning" | "students") =>
    `/coordinator/monitoring/${tab}`,
  sessions: "/coordinator/sessions",
} as const;
