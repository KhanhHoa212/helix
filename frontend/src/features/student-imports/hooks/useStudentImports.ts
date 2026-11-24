import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/AuthContext";
import { studentImportsApi } from "@/features/student-imports/api/studentImportsApi";
import { invalidateAcademicOperations } from "@/features/coordinator/queryKeys";
import type {
  ImportBatchListParams,
  ReviewImportBatchInput,
  SubmitImportBatchInput,
} from "@/features/student-imports/types";

export const studentImportKeys = {
  all: ["student-imports"] as const,
  list: (actorScope: string | null, params: ImportBatchListParams) =>
    ["student-imports", actorScope, "list", params] as const,
  detail: (actorScope: string | null, id: number) =>
    ["student-imports", actorScope, "detail", id] as const,
};

export function useImportBatches(
  params: ImportBatchListParams,
  options: { enabled?: boolean } = {},
) {
  const { user } = useAuth();
  const actorScope = user ? `${user.id}:${user.role}` : null;
  return useQuery({
    queryKey: studentImportKeys.list(actorScope, params),
    queryFn: ({ signal }) => studentImportsApi.list(params, { signal }),
    enabled: Boolean(user) && (options.enabled ?? true),
  });
}

export function useImportBatch(id: number) {
  const { user } = useAuth();
  const actorScope = user ? `${user.id}:${user.role}` : null;
  return useQuery({
    queryKey: studentImportKeys.detail(actorScope, id),
    queryFn: ({ signal }) => studentImportsApi.detail(id, { signal }),
    enabled: Boolean(user) && Number.isSafeInteger(id) && id > 0,
  });
}

export function useSubmitImportBatch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SubmitImportBatchInput) =>
      studentImportsApi.submit(input),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: studentImportKeys.all });
      void client.invalidateQueries({ queryKey: ["hope-school"] });
    },
  });
}

export function useReviewBatchDecisions(id: number) {
  const { user } = useAuth();
  const actorScope = user ? `${user.id}:${user.role}` : null;
  const client = useQueryClient();
  return useMutation({
    onMutate: () => ({ actorScope }),
    mutationFn: (input: ReviewImportBatchInput) =>
      studentImportsApi.review(id, input),
    onSuccess: (batch, _input, context) => {
      client.setQueryData(
        studentImportKeys.detail(context?.actorScope ?? null, batch.id),
        batch,
      );
      void client.invalidateQueries({ queryKey: studentImportKeys.all });
      void client.invalidateQueries({ queryKey: ["hope-school"] });
      void client.invalidateQueries({ queryKey: ["admin-users"] });
      void client.invalidateQueries({ queryKey: ["classes"] });
      void client.invalidateQueries({ queryKey: ["enrollments"] });
      void client.invalidateQueries({ queryKey: ["class-enrollments"] });
      void invalidateAcademicOperations(client);
    },
  });
}

export function useCancelImportBatch(id: number) {
  const { user } = useAuth();
  const actorScope = user ? `${user.id}:${user.role}` : null;
  const client = useQueryClient();
  return useMutation({
    onMutate: () => ({ actorScope }),
    mutationFn: (input: { expectedUpdatedAt: string }) =>
      studentImportsApi.cancel(id, input.expectedUpdatedAt),
    onSuccess: (batch, _input, context) => {
      client.setQueryData(
        studentImportKeys.detail(context?.actorScope ?? null, batch.id),
        batch,
      );
      void client.invalidateQueries({ queryKey: studentImportKeys.all });
      void client.invalidateQueries({ queryKey: ["hope-school"] });
    },
  });
}
