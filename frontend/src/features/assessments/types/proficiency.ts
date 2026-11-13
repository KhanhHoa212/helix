export type QuestionType = "SingleChoice" | "MultipleChoice";
export type CourseLevel = "Beginner" | "Elementary" | "Intermediate";
export type CefrLevel = "A1" | "A2" | "B1" | "B2" | "C1" | "C2";

export const CEFR_LABEL: Record<CefrLevel, string> = {
  A1: "A1 · Beginner",
  A2: "A2 · Elementary",
  B1: "B1 · Intermediate",
  B2: "B2 · Upper-Intermediate",
  C1: "C1 · Advanced",
  C2: "C2 · Proficient",
};
