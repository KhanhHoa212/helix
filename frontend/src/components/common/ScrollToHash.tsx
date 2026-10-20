import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/**
 * Finds the nearest scrollable parent container for a given element.
 * If none is found or if the container is document body/html, returns window.
 */
function getScrollParent(node: HTMLElement | null): HTMLElement | Window {
  let parent = node?.parentElement;
  while (
    parent &&
    parent !== document.body &&
    parent !== document.documentElement
  ) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (overflowY === "auto" || overflowY === "scroll") {
      return parent;
    }
    parent = parent.parentElement;
  }
  return window;
}

/**
 * Checks whether an element is truly rendered, visible, and already aligned near
 * the top of its scrolling container (to avoid double-scroll when ScrollRestoration
 * has already handled it).
 */
function isElementVisibleAndAligned(el: HTMLElement): boolean {
  // 1. If element is not rendered or display: none / hidden, it is not positioned
  if (!el.getClientRects().length) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;

  const scrollParent = getScrollParent(el);

  if (scrollParent === window) {
    // For window scroll: account for sticky header (~52px).
    // An element positioned near top is typically within [45px, 110px] below header,
    // or [0, 60px] if no sticky header / has scroll-margin-top.
    return rect.top >= 0 && rect.top <= 110;
  } else {
    // For contained scroll container: check relative offset to parent container top
    const parentRect = (scrollParent as HTMLElement).getBoundingClientRect();
    const relativeTop = rect.top - parentRect.top;
    return relativeTop >= 0 && relativeTop <= 60;
  }
}

/**
 * ScrollToHash ensures that navigation with a URL hash (e.g. /page#section)
 * accurately scrolls to the target anchor, even when the destination page
 * or component is lazy-loaded via React.lazy / Suspense chunks.
 *
 * It safely handles malformed URI components, checks visibility and alignment,
 * observes both childList and attribute changes, and cleans up when pathname/hash changes.
 */
export default function ScrollToHash() {
  const { hash, pathname } = useLocation();

  useEffect(() => {
    if (!hash) return;

    let targetId: string;
    try {
      targetId = decodeURIComponent(hash.replace(/^#/, ""));
    } catch {
      return;
    }

    if (!targetId) return;

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const attemptScroll = () => {
      if (cancelled) return false;
      const element = document.getElementById(targetId);
      if (!element) return false;

      // If element is display: none or hidden, don't consider it scrolled
      if (!element.getClientRects().length) return false;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return false;

      // If element is already properly visible and aligned at top, avoid duplicate scroll
      if (!isElementVisibleAndAligned(element)) {
        element.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      return true;
    };

    // 1. Check if element is already present, visible, and positioned
    if (attemptScroll()) {
      return;
    }

    // 2. Observe DOM mutations (for lazy-loaded chunks) and attribute changes (display/hidden toggles)
    observer = new MutationObserver(() => {
      if (attemptScroll()) {
        observer?.disconnect();
        observer = null;
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
    });

    // 3. Safety timeout: 10s for slow network / cold lazy chunk downloads
    timeoutId = setTimeout(() => {
      observer?.disconnect();
      observer = null;
    }, 10000);

    return () => {
      cancelled = true;
      observer?.disconnect();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [hash, pathname]);

  return null;
}
