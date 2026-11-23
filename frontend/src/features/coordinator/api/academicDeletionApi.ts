import client from "@/shared/api/client";
import type { ApiRequestConfig } from "@/shared/types/api";
import type {
  AcademicDeletionImpact,
  AcademicDeletionKind,
  DeleteWithContentsResult,
} from "@/features/coordinator/types";

// One shape for programs, courses and classes: the backend serves the same two calls under each controller.
const segments: Record<AcademicDeletionKind, string> = {
  Program: "programs",
  Course: "courses",
  Class: "classes",
};

export const academicDeletionApi = {
  /** The numbers shown in the confirmation dialog before anything is deleted. */
  impact: async (
    kind: AcademicDeletionKind,
    id: number,
    config: ApiRequestConfig = {},
  ): Promise<AcademicDeletionImpact> =>
    (
      await client.get<AcademicDeletionImpact>(
        `/${segments[kind]}/${id}/deletion-impact`,
        config,
      )
    ).data,
  /** Permanently deletes the record with its contents. The server checks the typed name itself. */
  deleteWithContents: async (
    kind: AcademicDeletionKind,
    id: number,
    confirmName: string,
    config: ApiRequestConfig = {},
  ): Promise<DeleteWithContentsResult> =>
    (
      await client.post<DeleteWithContentsResult>(
        `/${segments[kind]}/${id}/delete-with-contents`,
        { confirmName },
        config,
      )
    ).data,
};
