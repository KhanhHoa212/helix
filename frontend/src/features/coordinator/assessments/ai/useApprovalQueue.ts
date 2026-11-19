import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { toPagePx } from "@/shared/utils/zoom";

/** Keep the visible reading position while confirmed approvals leave the queue. */
export function useApprovalQueue(
  main: RefObject<HTMLElement | null>,
  runId: string,
) {
  const [held, setHeld] = useState({ runId, ids: [] as string[] });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusOrigin = useRef<string | undefined>(undefined);
  const mountedRun = useRef<string | null>(runId);
  const movement = useRef<{
    runId: string;
    anchorId?: string;
    top: number;
    focusId?: string;
    moveFocus: boolean;
    positions: Map<string, number>;
  } | null>(null);
  useEffect(() => {
    mountedRun.current = runId;
    return () => {
      mountedRun.current = null;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [runId]);
  const heldIds = held.runId === runId ? held.ids : [];

  useLayoutEffect(() => {
    const saved = movement.current;
    if (!saved || saved.runId !== runId || !main.current) return;
    movement.current = null;
    const rows = [
      ...main.current.querySelectorAll<HTMLElement>("[data-ai-proposal]"),
    ];
    const anchor = rows.find(
      (row) => row.dataset.aiProposal === saved.anchorId,
    );
    if (anchor)
      main.current.scrollBy({
        top: toPagePx(anchor.getBoundingClientRect().top - saved.top),
        behavior: "instant",
      });
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const row of rows) {
        const before = saved.positions.get(row.dataset.aiProposal!);
        const distance =
          before === undefined
            ? 0
            : toPagePx(before - row.getBoundingClientRect().top);
        if (Math.abs(distance) > 2)
          row.animate(
            [
              { transform: `translateY(${distance}px)` },
              { transform: "translateY(0)" },
            ],
            { duration: 180, easing: "ease-out" },
          );
      }
    }
    if (saved.moveFocus) {
      const next = rows.find((row) => row.dataset.aiProposal === saved.focusId);
      const target =
        next?.querySelector<HTMLElement>("[data-ai-heading]") ??
        main.current.querySelector<HTMLElement>("[data-ai-review-complete]") ??
        main.current;
      target.focus({ preventScroll: true });
    }
  }, [held, runId, main]);

  return {
    heldIds,
    rememberFocus(ids: string[]) {
      const id = (
        document.activeElement?.closest(
          "[data-ai-proposal]",
        ) as HTMLElement | null
      )?.dataset.aiProposal;
      focusOrigin.current = id && ids.includes(id) ? id : undefined;
    },
    hold(ids: string[]) {
      if (mountedRun.current !== runId) return;
      if (timer.current) clearTimeout(timer.current);
      setHeld({ runId, ids });
    },
    finish(ids: string[], order: string[]) {
      if (mountedRun.current !== runId) return;
      if (timer.current) clearTimeout(timer.current);
      setHeld({ runId, ids });
      if (!ids.length) return;
      timer.current = setTimeout(() => {
        const container = main.current;
        if (container) {
          const rows = [
            ...container.querySelectorAll<HTMLElement>("[data-ai-proposal]"),
          ];
          const top = container.getBoundingClientRect().top + 12;
          const reading = rows.find((row) => {
            const bounds = row.getBoundingClientRect();
            return (
              bounds.bottom > top &&
              bounds.top < container.getBoundingClientRect().bottom
            );
          });
          const firstRemoved = order.findIndex((id) => ids.includes(id));
          const focusId =
            order.slice(firstRemoved + 1).find((id) => !ids.includes(id)) ??
            order
              .slice(0, firstRemoved)
              .reverse()
              .find((id) => !ids.includes(id));
          const readingRemoved =
            reading && ids.includes(reading.dataset.aiProposal!);
          movement.current = {
            runId,
            anchorId: readingRemoved ? focusId : reading?.dataset.aiProposal,
            top: readingRemoved
              ? Math.max(top, reading.getBoundingClientRect().top)
              : (reading?.getBoundingClientRect().top ?? top),
            focusId,
            moveFocus:
              Boolean(readingRemoved) &&
              (ids.includes(
                (
                  document.activeElement?.closest(
                    "[data-ai-proposal]",
                  ) as HTMLElement | null
                )?.dataset.aiProposal ?? "",
              ) ||
                (document.activeElement === document.body &&
                  ids.includes(focusOrigin.current ?? ""))),
            positions: new Map(
              rows.map((row) => [
                row.dataset.aiProposal!,
                row.getBoundingClientRect().top,
              ]),
            ),
          };
        }
        setHeld({ runId, ids: [] });
      }, 900);
    },
  };
}
