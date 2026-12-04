import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getLanguage } from "@/shared/i18n";
import { usersApi } from "../api/usersApi";
import { ADMIN_USERS_QUERY_KEY } from "./useUsers";
import type { BulkImportRowInput } from "../types";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import { downloadBlob } from "@/shared/utils/downloadFile";

export const CLASS_LOOKUP_QUERY_KEY = ["admin", "class-lookup"] as const;

export function useClassLookup() {
  return useQuery({
    queryKey: CLASS_LOOKUP_QUERY_KEY,
    queryFn: ({ signal }) => usersApi.getClassLookup({ signal }),
    // Seat counts change with every enrollment, transfer or drop; keep the snapshot short-lived.
    staleTime: 30_000,
    refetchOnMount: "always",
  });
}

export function useValidateImport() {
  return useMutation({
    mutationFn: ({ file, classId }: { file: File; classId: number | null }) =>
      usersApi.validateImportFile(file, classId),
  });
}

export interface ConfirmBulkImportVariables {
  clientRequestId: string;
  rows: BulkImportRowInput[];
  fileName?: string;
  /** Required: students are always imported into an existing class. */
  classId: number;
}

export function useConfirmBulkImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      clientRequestId,
      rows,
      fileName,
      classId,
    }: ConfirmBulkImportVariables) =>
      usersApi.confirmBulkImport(clientRequestId, rows, classId, fileName),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_USERS_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: CLASS_LOOKUP_QUERY_KEY });
      // Make the class roster and academic views show the new students immediately.
      for (const queryKey of [
        ["class-enrollments"],
        ["enrollments"],
        ["classes"],
        ["hope-school"],
      ]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      void invalidateAcademicOperations(queryClient);
    },
  });
}

export async function downloadStudentImportTemplate() {
  const blob = await usersApi.downloadImportTemplate(getLanguage());
  downloadBlob(blob, "student_import_template.xlsx");
}
