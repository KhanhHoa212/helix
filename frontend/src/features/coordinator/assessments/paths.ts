export const assessmentRoutes = {
  list: "/coordinator/assessments",
  questionBank: "/coordinator/question-bank",
  aiRun: (runId: string) =>
    `/coordinator/question-bank/ai/${encodeURIComponent(runId)}`,
  detail: (assessmentId: string | number) =>
    `/coordinator/assessments/${assessmentId}`,
  results: "/coordinator/assessments/results",
  classes: "/coordinator/classes",
} as const;
