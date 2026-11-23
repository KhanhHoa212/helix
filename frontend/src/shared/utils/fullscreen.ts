type FullscreenMethod = () => void | Promise<void>;

/** Includes the prefixed API used by older WebKit-based browser windows. */
export interface FullscreenHost extends EventTarget {
  documentElement: {
    requestFullscreen?: FullscreenMethod;
    webkitRequestFullscreen?: FullscreenMethod;
  };
  fullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  exitFullscreen?: FullscreenMethod;
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: FullscreenMethod;
}

function fullscreenElement(host: FullscreenHost) {
  return host.fullscreenElement ?? host.webkitFullscreenElement ?? null;
}

function fullscreenApi(host: FullscreenHost) {
  const root = host.documentElement;
  const standard =
    typeof root.requestFullscreen === "function" &&
    typeof host.exitFullscreen === "function";
  const webkit =
    typeof root.webkitRequestFullscreen === "function" &&
    typeof host.webkitExitFullscreen === "function";

  // Exit with the same API that owns the active fullscreen element.
  if (webkit && host.webkitFullscreenElement) {
    return {
      enter: () => root.webkitRequestFullscreen!(),
      exit: () => host.webkitExitFullscreen!(),
    };
  }
  if (standard && (host.fullscreenEnabled || host.fullscreenElement)) {
    return {
      enter: () => root.requestFullscreen!(),
      exit: () => host.exitFullscreen!(),
    };
  }
  if (webkit && host.webkitFullscreenEnabled) {
    return {
      enter: () => root.webkitRequestFullscreen!(),
      exit: () => host.webkitExitFullscreen!(),
    };
  }
  return null;
}

export function isFullscreenSupported(host: FullscreenHost | null) {
  return host !== null && fullscreenApi(host) !== null;
}

export function isFullscreenActive(host: FullscreenHost | null) {
  return host !== null && fullscreenElement(host) !== null;
}

export function subscribeFullscreen(
  host: FullscreenHost | null,
  notify: () => void,
) {
  host?.addEventListener("fullscreenchange", notify);
  host?.addEventListener("webkitfullscreenchange", notify);
  return () => {
    host?.removeEventListener("fullscreenchange", notify);
    host?.removeEventListener("webkitfullscreenchange", notify);
  };
}

export function changeFullscreen(host: FullscreenHost, timeoutMs = 10_000) {
  const api = fullscreenApi(host);
  if (!api) return Promise.reject(new Error("Fullscreen is unavailable."));
  const entering = !isFullscreenActive(host);

  return new Promise<void>((resolve, reject) => {
    let settled = false;
    const finish = (error?: unknown) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      host.removeEventListener("fullscreenerror", onError);
      host.removeEventListener("webkitfullscreenerror", onError);
      if (error) reject(error);
      else resolve();
    };
    const hasChanged = () =>
      entering
        ? fullscreenElement(host) === host.documentElement
        : !isFullscreenActive(host);
    const onChange = () => {
      if (hasChanged()) finish();
    };
    const onError = () => finish(new Error("Fullscreen was refused."));
    const unsubscribe = subscribeFullscreen(host, onChange);
    host.addEventListener("fullscreenerror", onError);
    host.addEventListener("webkitfullscreenerror", onError);
    const timer = setTimeout(() => {
      if (hasChanged()) finish();
      else finish(new Error("Fullscreen did not finish switching."));
    }, timeoutMs);

    try {
      // Call immediately during the user's click, before any asynchronous work.
      const operation = entering ? api.enter() : api.exit();
      void Promise.resolve(operation).then(onChange, finish);
    } catch (error) {
      finish(error);
    }
  });
}
