export const placementRoutes = {
  intro: "/student/learning-profile#placement",
  result: (attemptId: string | number) =>
    `/student/placement/attempt/${attemptId}/result`,
} as const;
