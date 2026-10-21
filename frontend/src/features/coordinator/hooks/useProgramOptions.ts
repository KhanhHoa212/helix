import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";

/** Reuse the paged directory API; never silently truncate a parent selector at 100. */
export function useProgramOptions(enabled = true) {
  return useApiResource(
    async (signal) => {
      const first = await programsApi.list(
        { pageNumber: 1, pageSize: 100 },
        { signal },
      );
      const items = pageItems(first);
      for (let pageNumber = 2; pageNumber <= pageCount(first); pageNumber++) {
        signal.throwIfAborted();
        const page = await programsApi.list(
          { pageNumber, pageSize: 100 },
          { signal },
        );
        items.push(...pageItems(page));
      }
      return items;
    },
    [],
    {
      enabled,
      queryKey: coordinatorQueryKeys.programs.list(["options", "all-pages"]),
    },
  );
}
