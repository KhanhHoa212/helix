import type { ComponentProps } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";

/** Structural breadcrumbs stay stable; this link remembers the search/list origin. */
export function AcademicEntityLink(props: ComponentProps<typeof Link>) {
  const location = useLocation();
  return (
    <Link
      {...props}
      state={{
        backTo: `${location.pathname}${location.search}${location.hash}`,
      }}
    />
  );
}

export function WorkspaceBackLink() {
  const location = useLocation();
  const state: unknown = location.state;
  const backTo =
    state && typeof state === "object" && "backTo" in state
      ? state.backTo
      : null;
  const isDashboardPreview =
    typeof backTo === "string" &&
    /^\/coordinator\/dashboard-preview(\?[^#]*)?(#dashboard-[a-z-]+)?$/.test(
      backTo,
    );
  const isOverview = backTo === "/coordinator";
  const isMonitoring =
    typeof backTo === "string" &&
    /^\/coordinator\/monitoring(\/(operations|learning|students))?(\?[^#]*)?(#[a-z-]+)?$/.test(
      backTo,
    );
  if (
    typeof backTo !== "string" ||
    (!isDashboardPreview &&
      !isOverview &&
      !isMonitoring &&
      !/^\/coordinator\/(programs|courses|classes)(\/\d+(\/(setup|sessions|schedule|mentor|students))?)?(\?[^#]*)?(#[a-z-]+)?$/.test(
        backTo,
      ))
  )
    return null;
  const pathname = backTo.split(/[?#]/)[0];
  if (pathname === location.pathname) return null;
  const label = isDashboardPreview
    ? "Back to dashboard preview"
    : isOverview
      ? "Back to overview"
      : isMonitoring
        ? "Back to monitoring"
        : /^\/coordinator\/programs\/\d+$/.test(pathname)
          ? "Back to program"
          : /^\/coordinator\/courses\/\d+$/.test(pathname)
            ? "Back to course"
            : "Back to results";
  return (
    <Link
      to={backTo}
      className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
    >
      <ArrowLeft size={14} aria-hidden="true" /> {label}
    </Link>
  );
}
