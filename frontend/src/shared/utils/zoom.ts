/**
 * The app renders at a page zoom (see --app-zoom in index.css). Under CSS zoom,
 * getBoundingClientRect(), clientX/Y and innerWidth/innerHeight are screen pixels,
 * while lengths written into styles and scroll offsets are page pixels.
 * Convert a screen distance with toPagePx() before using it as a style or scroll value,
 * and a page length (offsetWidth/Height) with toScreenPx() before comparing it to a rect.
 */
export function pageZoom(): number {
  if (typeof document === "undefined") return 1;
  const root = document.documentElement as HTMLElement & {
    currentCSSZoom?: number;
  };
  const zoom = root.currentCSSZoom ?? Number(getComputedStyle(root).zoom);
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
}

export const toPagePx = (screenPx: number) => screenPx / pageZoom();
export const toScreenPx = (pagePx: number) => pagePx * pageZoom();
