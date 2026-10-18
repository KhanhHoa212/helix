export const coordinatorRoutes = {
  overview: "/coordinator",
  monitoring: "/coordinator/monitoring",
  monitoringTab: (tab: "operations" | "learning" | "students") =>
    `/coordinator/monitoring/${tab}`,
  programs: "/coordinator/programs",
  program: (programId: number | string) => `/coordinator/programs/${programId}`,
  programCourses: (programId: number | string) =>
    `/coordinator/programs/${programId}#courses`,
  courses: "/coordinator/courses",
  course: (courseId: number | string) => `/coordinator/courses/${courseId}`,
  courseClasses: (courseId: number | string) =>
    `/coordinator/courses/${courseId}#classes`,
  classes: "/coordinator/classes",
  class: (classId: number | string) => `/coordinator/classes/${classId}`,
  classSettings: (classId: number | string) =>
    `/coordinator/classes/${classId}/settings`,
  classSetup: (classId: number | string) =>
    `/coordinator/classes/${classId}/settings`,
  classStudents: (classId: number | string) =>
    `/coordinator/classes/${classId}/students`,
  classSessions: (classId: number | string) =>
    `/coordinator/classes/${classId}/sessions`,
  classSchedule: (classId: number | string) =>
    `/coordinator/classes/${classId}/schedule`,
  classMentor: (classId: number | string) =>
    `/coordinator/classes/${classId}/mentor`,
  enrollment: "/coordinator/enrollment",
  sessions: "/coordinator/sessions",
} as const;
