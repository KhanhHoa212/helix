import { useEffect, useMemo, useState } from "react";
import { isRouteErrorResponse, useRouteError } from "react-router-dom";
import SystemErrorPage from "./SystemErrorPage";
import {
  AUTO_RELOAD_KEY,
  isChunkLoadError,
  shouldAutoReload,
} from "./errorKind";

function readLastReload(): number | null {
  try {
    return Number(window.sessionStorage.getItem(AUTO_RELOAD_KEY)) || null;
  } catch {
    return null;
  }
}

/**
 * Root route errorElement. Renders outside AuthProvider and QueryClientProvider,
 * so it must not use useAuth or useQuery.
 */
export default function RouteErrorPage() {
  const error = useRouteError();
  const chunkError = isChunkLoadError(error);
  const [autoReloading] = useState(() => {
    if (!chunkError || typeof window === "undefined") return false;
    return shouldAutoReload(Date.now(), readLastReload());
  });

  const notFound = useMemo(
    () => isRouteErrorResponse(error) && error.status === 404,
    [error],
  );

  useEffect(() => {
    console.error("[HELIX] Unhandled route error", error);
  }, [error]);

  useEffect(() => {
    if (!autoReloading) return;
    try {
      window.sessionStorage.setItem(AUTO_RELOAD_KEY, String(Date.now()));
    } catch {
      // Ignore: reload anyway.
    }
    window.location.reload();
  }, [autoReloading]);

  const reload = () => window.location.reload();

  if (chunkError) {
    return (
      <SystemErrorPage
        kind="updated"
        homeHref="/"
        homeReload
        reloading={autoReloading}
        onReload={reload}
      />
    );
  }
  if (notFound) {
    return <SystemErrorPage kind="notFound" homeHref="/" homeReload />;
  }
  return (
    <SystemErrorPage kind="crash" homeHref="/" homeReload onReload={reload} />
  );
}
