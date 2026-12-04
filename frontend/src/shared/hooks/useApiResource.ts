import {
  keepPreviousData as keepPreviousQueryData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useId } from "react";

import { normalizeApiError, type ApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { PagedResponse } from "@/shared/types/api";

type ResourceUpdater<T> = T | ((current: T | null) => T);

export function useApiResource<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  dependencies: readonly unknown[] = [],
  options: {
    queryKey?: readonly unknown[];
    enabled?: boolean;
    staleTime?: number;
    keepPreviousData?: boolean;
    refetchOnWindowFocus?: boolean | "always";
    refetchInterval?: number;
    /** Data to show at once (for example a saved copy); it is refetched when older than the stale time. */
    initialData?: T;
    initialDataUpdatedAt?: number;
  } = {},
) {
  const scopeId = useId();
  const queryKey = options.queryKey ?? [
    "api-resource",
    scopeId,
    ...dependencies,
  ];
  const queryClient = useQueryClient();
  const query = useQuery<T, ApiError>({
    queryKey,
    enabled: options.enabled ?? true,
    ...(options.staleTime !== undefined
      ? { staleTime: options.staleTime }
      : {}),
    ...(options.keepPreviousData
      ? { placeholderData: keepPreviousQueryData }
      : {}),
    ...(options.refetchOnWindowFocus !== undefined
      ? { refetchOnWindowFocus: options.refetchOnWindowFocus }
      : {}),
    ...(options.refetchInterval !== undefined
      ? { refetchInterval: options.refetchInterval }
      : {}),
    ...(options.initialData !== undefined
      ? {
          initialData: options.initialData,
          initialDataUpdatedAt: options.initialDataUpdatedAt,
        }
      : {}),
    queryFn: async ({ signal }) => {
      try {
        return await loader(signal);
      } catch (error) {
        throw normalizeApiError(error);
      }
    },
  });

  return {
    data: query.data ?? null,
    error: query.error,
    loading: query.isPending,
    refreshing: query.isFetching && !query.isPending,
    reload: () => void query.refetch(),
    setData: (next: ResourceUpdater<T>) =>
      queryClient.setQueryData<T>(queryKey, (current) =>
        typeof next === "function"
          ? (next as (value: T | null) => T)(current ?? null)
          : next,
      ),
  };
}

export function pageItems<T>(
  page: PagedResponse<T> | readonly T[] | null | undefined,
): T[] {
  return Array.isArray(page)
    ? [...page]
    : ((page as PagedResponse<T> | null | undefined)?.items ?? []);
}

export function pageCount<T>(
  page: PagedResponse<T> | readonly T[] | null | undefined,
): number {
  if (!page || Array.isArray(page)) return 1;
  const response = page as PagedResponse<T>;
  return (
    response.totalPages ||
    Math.max(
      1,
      Math.ceil(
        (response.totalCount || response.items.length) /
          (response.pageSize || DEFAULT_PAGE_SIZE),
      ),
    )
  );
}
