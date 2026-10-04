import type { PaginationParams, PagedResponse } from "@/shared/types/api";

export interface ExerciseTemplate {
  id: number;
  title: string;
  skillAreaId: number;
  skillAreaName: string;
  status: "draft" | "queued" | "converting" | "ready" | "failed";
  questionCount: number;
  createdAt: string;
  updatedAt: string;
  failure?: string | null;
}

export interface ExerciseTemplateDetail extends ExerciseTemplate {
  draftJson?: string | null;
  pagesJson?: string | null;
  questionImagesJson?: string | null;
  sourceName?: string | null;
}

export interface ExerciseTemplateListParams extends PaginationParams {
  search?: string;
  skillAreaId?: number;
}

export interface CreateTemplateInput {
  title: string;
  skillAreaId: number;
  draftJson?: string;
}

export interface UpdateTemplateInput {
  title: string;
  skillAreaId: number;
  draftJson: string;
  expectedUpdatedAt: string;
}

export interface AssignTemplateInput {
  classId: number;
  sessionId?: number | null;
  title: string;
  deadline: string;
  idempotencyKey: string;
}

export type ExerciseTemplatePage = PagedResponse<ExerciseTemplate>;
