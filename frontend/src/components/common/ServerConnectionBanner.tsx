import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw, WifiOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  getServerUnreachable,
  markServerReachable,
  probeServer,
  redirectToMaintenancePage,
  subscribeServerUnreachable,
} from "@/shared/api/connectionStatus";
import { useTranslation } from "@/shared/i18n";

const POLL_INTERVAL_MS = 5000;

/** Slim top bar shown while the API is unreachable; polls until it answers again. */
export default function ServerConnectionBanner() {
  const { t } = useTranslation("common");
  const queryClient = useQueryClient();
  const unreachable = useSyncExternalStore(
    subscribeServerUnreachable,
    getServerUnreachable,
    () => false,
  );
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine !== false,
  );

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  const bannerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = bannerRef.current;
    if (!unreachable || !element) return;
    const root = document.documentElement;
    const publish = () =>
      root.style.setProperty(
        "--server-banner-h",
        `${element.getBoundingClientRect().height}px`,
      );
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--server-banner-h");
    };
  }, [unreachable]);

  useEffect(() => {
    if (!unreachable) return;
    let timer: number | undefined;
    let cancelled = false;
    const poll = async () => {
      const result = await probeServer((input, init) => fetch(input, init));
      if (cancelled) return;
      if (result === "up") {
        markServerReachable();
        void queryClient.invalidateQueries({
          predicate: (query) => query.state.status === "error",
        });
      } else if (result === "maintenance") {
        redirectToMaintenancePage(
          (url) => window.location.replace(url),
          window.location,
        );
      } else {
        timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
      }
    };
    timer = window.setTimeout(() => void poll(), POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [unreachable, queryClient]);

  if (!unreachable) return null;
  const Icon = online ? RefreshCw : WifiOff;
  return (
    <div
      ref={bannerRef}
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[10000] bg-surface"
    >
      <div className="flex items-center justify-center gap-2 border-b border-amber-300 bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-800">
        <Icon
          className={`h-4 w-4 shrink-0 ${online ? "animate-spin motion-reduce:animate-none" : ""}`}
          aria-hidden="true"
        />
        <span>
          {online ? t("connection.updating") : t("connection.offline")}
        </span>
      </div>
    </div>
  );
}
