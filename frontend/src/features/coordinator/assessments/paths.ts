export const assessmentRoutes = {
  list: "/coordinator/assessments",
  detail: (assessmentId: string | number) =>
    `/coordinator/assessments/${assessmentId}`,
  results: "/coordinator/assessments/results",
  classes: "/coordinator/classes",
} as const;
