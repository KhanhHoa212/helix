import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { maintenanceApi, maintenanceQueryKeys } from "../api/maintenanceApi";
import { noticeKey, noticeState } from "../noticeState";
import MaintenanceNoticeCard from "./MaintenanceNoticeCard";

// Dismissal lasts for this tab (sessionStorage): closing the tab brings the card back.
const DISMISS_STORAGE_KEY = "helix.maintenance.noticeDismissed";
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const TICK_MS = 30 * 1000;

function readDismissedKey(): string | null {
  try {
    return window.sessionStorage.getItem(DISMISS_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Floating bottom-right card warning about the Admin-planned maintenance window. */
export default function MaintenanceNoticeBanner() {
  // Server render and prerender see no window: the card renders nothing there.
  const mounted = typeof window !== "undefined";
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [dismissedKey, setDismissedKey] = useState<string | null>(() =>
    typeof window === "undefined" ? null : readDismissedKey(),
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  const query = useQuery({
    queryKey: maintenanceQueryKeys.upcoming,
    queryFn: maintenanceApi.getUpcoming,
    staleTime: FIVE_MINUTES_MS,
    refetchInterval: FIVE_MINUTES_MS,
    refetchOnWindowFocus: true,
    retry: false,
    enabled: mounted,
  });

  const schedule = query.isError ? null : (query.data?.schedule ?? null);
  const state = mounted ? noticeState(schedule, nowMs, dismissedKey) : "hidden";
  if (!schedule || state === "hidden") return null;

  const started = nowMs >= Date.parse(schedule.startsAt);
  const dismiss = () => {
    const key = noticeKey(schedule);
    setDismissedKey(key);
    try {
      window.sessionStorage.setItem(DISMISS_STORAGE_KEY, key);
    } catch {
      /* storage unavailable: dismissal lasts for this page view only */
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-24 left-4 right-4 z-[60] sm:left-auto sm:right-4 sm:max-w-[400px]"
    >
      <MaintenanceNoticeCard
        state={state}
        started={started}
        startsAt={schedule.startsAt}
        endsAt={schedule.endsAt}
        nowMs={nowMs}
        onDismiss={dismiss}
      />
    </div>
  );
}
