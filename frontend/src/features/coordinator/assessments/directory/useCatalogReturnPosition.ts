import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  readCatalogSnapshot,
  type CatalogDirectorySnapshot,
} from "./catalogDirectoryModel";
import { toPagePx } from "@/shared/utils/zoom";

export function useCatalogSnapshot(state: unknown, scopeKey: string) {
  return useMemo(() => readCatalogSnapshot(state, scopeKey), [state, scopeKey]);
}

export function captureCatalogPosition(
  scopeKey: string,
  visibleCount: number,
  selectedIds: string[],
  highlightId: string | null,
): CatalogDirectorySnapshot {
  const rows = [
    ...document.querySelectorAll<HTMLElement>("[data-catalog-entry]"),
  ];
  const anchor = rows.find((node) => {
    const r = node.getBoundingClientRect();
    return r.bottom > 60 && r.top < window.innerHeight;
  });
  return {
    scopeKey,
    visibleCount,
    selectedIds: [...selectedIds],
    highlightId,
    scrollY: window.scrollY,
    anchorId: anchor?.dataset.catalogEntry ?? null,
    anchorOffset: anchor?.getBoundingClientRect().top ?? 60,
  };
}
export function restoreCatalogPosition(snapshot: CatalogDirectorySnapshot) {
  const anchor = [
    ...document.querySelectorAll<HTMLElement>("[data-catalog-entry]"),
  ].find((node) => node.dataset.catalogEntry === snapshot.anchorId);
  const top = anchor
    ? window.scrollY +
      toPagePx(anchor.getBoundingClientRect().top - snapshot.anchorOffset)
    : snapshot.scrollY;
  window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
}
export function useCatalogReturnPosition(
  snapshot: CatalogDirectorySnapshot | null,
  ready: boolean,
) {
  const restored = useRef<CatalogDirectorySnapshot | null>(null);
  const [restoredScope, setRestoredScope] = useState<string | null>(null);
  const restoring = Boolean(snapshot && restoredScope !== snapshot.scopeKey);
  useLayoutEffect(() => {
    if (!snapshot || !ready || restored.current === snapshot) return;
    let cancelled = false;
    const restore = () => {
      if (cancelled) return;
      restoreCatalogPosition(snapshot);
      restored.current = snapshot;
      setRestoredScope(snapshot.scopeKey);
    };
    const frame = requestAnimationFrame(restore);
    void document.fonts.ready.then(() => {
      if (!cancelled) restore();
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [snapshot, ready]);
  return restoring;
}
