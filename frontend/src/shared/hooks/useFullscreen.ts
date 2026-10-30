import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  changeFullscreen,
  isFullscreenActive,
  isFullscreenSupported,
  subscribeFullscreen,
} from "@/shared/utils/fullscreen";

const currentDocument = () =>
  typeof document === "undefined" ? null : document;

const subscribe = (notify: () => void) => {
  return subscribeFullscreen(currentDocument(), notify);
};

export function useFullscreen() {
  const isFullscreen = useSyncExternalStore(
    subscribe,
    () => isFullscreenActive(currentDocument()),
    () => false,
  );

  const isSupported = isFullscreenSupported(currentDocument());
  const [isPending, setIsPending] = useState(false);
  const isPendingRef = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const toggle = useCallback(async () => {
    const doc = currentDocument();
    if (!doc || !isSupported || isPendingRef.current) return;

    isPendingRef.current = true;
    setIsPending(true);
    try {
      await changeFullscreen(doc);
    } finally {
      isPendingRef.current = false;
      if (mounted.current) setIsPending(false);
    }
  }, [isSupported]);

  return { isFullscreen, isSupported, isPending, toggle };
}
