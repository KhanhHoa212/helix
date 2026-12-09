import type { PaginationParams } from "@/shared/types/api";

export type FileType = "Pdf" | "Docx" | "Video" | "Link" | "Audio";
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
  classId: number | null;
  folderId?: number | null;
  isShared?: boolean;
  isAttachedToClass?: boolean;
  uploadedBy: number;
  createdAt: string;
  updatedAt?: string;
  isArchived?: boolean;
}

export interface SessionMaterial {
  material: Material;
  displayOrder: number;
  attachedAt: string;
  isPostSession?: boolean;
}

export interface ClassSessionMaterial extends SessionMaterial {
  sessionId: number;
}

export interface MaterialListParams extends PaginationParams {
  search?: string;
  skillAreaId?: number;
  unassignedOnly?: boolean;
}

export interface MaterialUploadInput {
  classId?: number | null;
  shared?: boolean;
  folderId?: number | null;
  title: string;
  description?: string;
  fileType: FileType;
  skillAreaId: number;
  level: MaterialLevel;
  file?: File | null;
  externalUrl?: string;
}

export interface MaterialFolder {
  id: number;
  name: string;
  parentId: number | null;
}

export interface MaterialLibraryParams {
  shared: boolean;
  folderId?: number | null;
  folderPage?: number;
  filePage?: number;
  pageSize?: number;
  search?: string;
  level?: MaterialLevel;
  fileType?: FileType;
  archived?: boolean;
}
