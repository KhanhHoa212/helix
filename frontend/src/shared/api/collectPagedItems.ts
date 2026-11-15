import type { PagedResponse } from "../types/api";

/** Read every advertised page for screens that aggregate several collections. */
export async function collectPagedItems<T>(
  load: (pageNumber: number) => Promise<PagedResponse<T>>,
): Promise<T[]> {
  const first = await load(1);
  const items = [...first.items];
  for (let page = 2; items.length < first.totalCount; page++) {
    const next = await load(page);
    // Never silently present a truncated overview when a paging contract breaks.
    if (next.items.length === 0)
      throw new Error("The list changed. Refresh and try again.");
    items.push(...next.items);
  }
  return items;
}
