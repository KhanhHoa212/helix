import type { ApiRequestConfig as ClientRequestConfig } from "@/shared/api/client";

export interface PagedResponse<T> {
  items: T[];
  pageNumber: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage?: boolean;
  hasNextPage?: boolean;
}

export interface PaginationParams {
  pageNumber?: number;
  pageSize?: number;
}

export type ApiRequestConfig = ClientRequestConfig;

export interface UploadProgressEvent {
  loaded: number;
  total?: number;
}

export interface AccessUrlResponse {
  url: string;
}

export interface FeedbackMessage {
  tone: "success" | "danger" | "warning" | "info";
  text: string;
}

export interface MutationResult {
  success: boolean;
  message: string;
}
