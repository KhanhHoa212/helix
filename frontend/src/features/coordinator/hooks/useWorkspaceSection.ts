import { useEffect } from "react";
import { useLocation } from "react-router-dom";

export function useWorkspaceSection(
  section: "courses" | "classes",
  ready: boolean,
) {
  const { hash, pathname } = useLocation();
  useEffect(() => {
    if (ready && hash === `#${section}`) {
      document.getElementById(section)?.scrollIntoView({ block: "start" });
    }
  }, [hash, pathname, ready, section]);
}
