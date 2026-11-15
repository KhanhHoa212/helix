import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  CATALOG_BATCH_SIZE,
  initialCatalogLimit,
  type CatalogDirectorySnapshot,
} from "./catalogDirectoryModel";
import type { CatalogEntryDto } from "../types/catalog";

export function useCatalogBatch(
  entries: CatalogEntryDto[],
  scopeKey: string,
  snapshot: CatalogDirectorySnapshot | null,
  remote?: {
    hasMore: boolean;
    loading: boolean;
    loadMore: () => Promise<unknown>;
  },
) {
  const [state, setState] = useState(() => ({
    scopeKey,
    limit: remote
      ? Math.max(CATALOG_BATCH_SIZE, snapshot?.visibleCount ?? 0)
      : initialCatalogLimit(entries, snapshot),
    selectedIds: snapshot?.selectedIds ?? [],
    highlightId: snapshot?.highlightId ?? null,
  }));
  if (state.scopeKey !== scopeKey)
    setState({
      scopeKey,
      limit: remote
        ? Math.max(CATALOG_BATCH_SIZE, snapshot?.visibleCount ?? 0)
        : initialCatalogLimit(entries, snapshot),
      selectedIds: snapshot?.selectedIds ?? [],
      highlightId: snapshot?.highlightId ?? null,
    });
  const current =
    state.scopeKey === scopeKey
      ? state
      : {
          scopeKey,
          limit: remote
            ? Math.max(CATALOG_BATCH_SIZE, snapshot?.visibleCount ?? 0)
            : initialCatalogLimit(entries, snapshot),
          selectedIds: [] as string[],
          highlightId: snapshot?.highlightId ?? null,
        };
  const visibleCount = Math.min(current.limit, entries.length);
  const hasMore = visibleCount < entries.length || Boolean(remote?.hasMore);
  const [loading, startTransition] = useTransition();
  const locked = useRef(false);
  useEffect(() => {
    locked.current = false;
  }, [visibleCount, scopeKey]);
  const loadMore = useCallback(() => {
    if (locked.current || !hasMore) return;
    locked.current = true;
    if (remote && visibleCount >= entries.length && remote.hasMore) {
      setState((previous) =>
        previous.scopeKey !== scopeKey
          ? previous
          : { ...previous, limit: previous.limit + CATALOG_BATCH_SIZE },
      );
      void remote
        .loadMore()
        .catch(() => undefined)
        .finally(() => {
          locked.current = false;
        });
      return;
    }
    startTransition(() =>
      setState((previous) =>
        previous.scopeKey !== scopeKey
          ? previous
          : {
              ...previous,
              limit: Math.min(
                entries.length,
                previous.limit + CATALOG_BATCH_SIZE,
              ),
            },
      ),
    );
  }, [hasMore, scopeKey, entries.length, remote, visibleCount]);
  const setSelectedIds = useCallback(
    (value: string[] | ((previous: string[]) => string[])) => {
      setState((previous) => {
        if (previous.scopeKey !== scopeKey) return previous;
        return {
          ...previous,
          selectedIds:
            typeof value === "function" ? value(previous.selectedIds) : value,
        };
      });
    },
    [scopeKey],
  );
  const setHighlightId = useCallback(
    (id: string | null) =>
      setState((previous) =>
        previous.scopeKey === scopeKey
          ? { ...previous, highlightId: id }
          : previous,
      ),
    [scopeKey],
  );
  return {
    visibleCount,
    visibleEntries: entries.slice(0, visibleCount),
    hasMore,
    loading: loading || Boolean(remote?.loading),
    loadMore,
    selectedIds: current.selectedIds.filter((id) =>
      entries.some((e) => e.id === id),
    ),
    setSelectedIds,
    highlightId: current.highlightId,
    setHighlightId,
  };
}

export function useCatalogAutoLoad({
  enabled,
  hasMore,
  loading,
  loadMore,
}: {
  enabled: boolean;
  hasMore: boolean;
  loading: boolean;
  loadMore: () => void;
}) {
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = sentinel.current;
    if (
      !enabled ||
      !hasMore ||
      loading ||
      !node ||
      typeof IntersectionObserver !== "function"
    )
      return;
    let disposed = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!disposed && entries.some((e) => e.isIntersecting)) loadMore();
      },
      { rootMargin: "0px 0px 160px 0px" },
    );
    observer.observe(node);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [enabled, hasMore, loading, loadMore]);
  return sentinel;
}
