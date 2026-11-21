import type { QueryClient, QueryKey } from "@tanstack/react-query";

/** A list response as cached: a plain array or a page with `items`. */
type ListData<T> = readonly T[] | { items: readonly T[] };

/**
 * Show a change in every cached list under `queryKey` before the server confirms it.
 * Returns a function that puts the previous lists back, for when the server refuses.
 * In-flight reads of those lists are cancelled so they cannot overwrite the change.
 */
export function patchCachedLists<T>(
  client: QueryClient,
  queryKey: QueryKey,
  change: (items: readonly T[]) => readonly T[],
): () => void {
  void client.cancelQueries({ queryKey });
  const snapshots = client.getQueriesData<ListData<T>>({ queryKey });
  for (const [key, data] of snapshots) {
    if (!data) continue;
    if (Array.isArray(data)) client.setQueryData(key, change(data));
    else if ("items" in data && Array.isArray(data.items)) {
      const items = change(data.items);
      const total = (data as { totalCount?: number }).totalCount;
      client.setQueryData(key, {
        ...data,
        items,
        // Keep the page count honest when an item disappears or appears.
        ...(typeof total === "number"
          ? {
              totalCount: Math.max(0, total + items.length - data.items.length),
            }
          : {}),
      });
    }
  }
  return () => {
    for (const [key, data] of snapshots) client.setQueryData(key, data);
  };
}

export const removeItem =
  <T extends { id: number }>(id: number) =>
  (items: readonly T[]) =>
    items.filter((item) => item.id !== id);

export const replaceItem =
  <T extends { id: number }>(id: number, next: (item: T) => T) =>
  (items: readonly T[]) =>
    items.map((item) => (item.id === id ? next(item) : item));
