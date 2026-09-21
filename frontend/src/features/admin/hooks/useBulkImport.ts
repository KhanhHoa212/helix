import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usersApi } from "../api/usersApi";
import { ADMIN_USERS_QUERY_KEY } from "./useUsers";
import type { BulkImportRowInput } from "../types";

export function useValidateImport() {
  return useMutation({
    mutationFn: (file: File) => usersApi.validateImportFile(file),
  });
}

export function useConfirmBulkImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rows: BulkImportRowInput[]) => usersApi.confirmBulkImport(rows),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: [ADMIN_USERS_QUERY_KEY] });
    },
  });
}

export async function downloadStudentImportTemplate() {
  const blob = await usersApi.downloadImportTemplate();
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "student_import_template.xlsx";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.URL.revokeObjectURL(url);
}
