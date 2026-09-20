export const placementRoutes = {
  intro: "/student/placement",
  take: (attemptId: string | number) => `/student/placement/take/${attemptId}`,
  result: (attemptId: string | number) =>
    `/student/placement/attempt/${attemptId}/result`,
} as const;
