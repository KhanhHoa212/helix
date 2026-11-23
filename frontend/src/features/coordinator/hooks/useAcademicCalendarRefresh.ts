import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";

/** Refresh date-derived read models at midnight VN, and after a suspended tab wakes. */
export function useAcademicCalendarRefresh(enabled: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const dayMs = 86_400_000;
    const offset = 7 * 3_600_000;
    let day = Math.floor((Date.now() + offset) / dayMs);
    let timer: ReturnType<typeof setTimeout>;
    const check = () => {
      const now = Date.now();
      const currentDay = Math.floor((now + offset) / dayMs);
      if (currentDay !== day) {
        day = currentDay;
        void client.invalidateQueries({ queryKey: coordinatorQueryKeys.all });
      }
      clearTimeout(timer);
      timer = setTimeout(check, dayMs - ((now + offset) % dayMs) + 100);
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [enabled, client]);
}
