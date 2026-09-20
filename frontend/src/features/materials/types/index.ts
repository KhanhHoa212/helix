import type { PaginationParams } from "@/shared/types/api";

export type FileType = "Pdf" | "Docx" | "Video" | "Link";
export type MaterialLevel = "Beginner" | "Elementary" | "Intermediate" | "All";

export interface Material {
  id: number;
  title: string;
  description?: string | null;
  fileType: FileType;
  fileSize?: number | null;
  skillAreaId: number;
  skillAreaName: string;
  level: MaterialLevel;
  classId: number;
  uploadedBy: number;
  createdAt: string;
}

export interface SessionMaterial {
  material: Material;
  displayOrder: number;
  attachedAt: string;
}

export type MaterialListParams = PaginationParams;

export interface MaterialUploadInput {
  classId: number;
  title: string;
  description?: string;
  fileType: FileType;
  skillAreaId: number;
  level: MaterialLevel;
  file?: File | null;
  externalUrl?: string;
}
