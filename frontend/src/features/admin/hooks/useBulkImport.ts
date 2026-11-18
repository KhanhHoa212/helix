import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getLanguage } from "@/shared/i18n";
import { usersApi } from "../api/usersApi";
import { ADMIN_USERS_QUERY_KEY } from "./useUsers";
import type { BulkImportRowInput } from "../types";
import { downloadBlob } from "@/shared/utils/downloadFile";

export const CLASS_LOOKUP_QUERY_KEY = ["admin", "class-lookup"] as const;

export function useClassLookup() {
  return useQuery({
    queryKey: CLASS_LOOKUP_QUERY_KEY,
    queryFn: ({ signal }) => usersApi.getClassLookup({ signal }),
    staleTime: 5 * 60 * 1000,
  });
}

export function useValidateImport() {
  return useMutation({
    mutationFn: (file: File) => usersApi.validateImportFile(file),
  });
}

export interface ConfirmBulkImportVariables {
  clientRequestId: string;
  rows: BulkImportRowInput[];
  fileName?: string;
  classId?: number | null;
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
      usersApi.confirmBulkImport(clientRequestId, rows, fileName, classId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_USERS_QUERY_KEY] });
      void queryClient.invalidateQueries({ queryKey: CLASS_LOOKUP_QUERY_KEY });
    },
  });
}

export async function downloadStudentImportTemplate() {
  const blob = await usersApi.downloadImportTemplate(getLanguage());
  downloadBlob(blob, "student_import_template.xlsx");
}
