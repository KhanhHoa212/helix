import { useEffect, useRef } from "react";

/** Only explicit closing restores focus; typing into filters must never lose focus. */
export function useInspectorFocusReturn(
  id: number | null,
  entity: "program" | "course",
) {
  const pending = useRef<number | null>(null);
  useEffect(() => {
    if (id !== null || pending.current === null) return;
    const target = pending.current;
    pending.current = null;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const trigger = Array.from(
          document.querySelectorAll<HTMLButtonElement>(
            `button[data-${entity}-id="${target}"]`,
          ),
        ).find((element) => element.getClientRects().length > 0);
        const search = document.querySelector<HTMLInputElement>(
          `input[aria-label="Search ${entity}s"]`,
        );
        (trigger ?? search)?.focus({ preventScroll: true });
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [id, entity]);
  return () => {
    pending.current = id;
  };
}
