import { useTranslation } from "@/shared/i18n";
import type { ComponentProps } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/shared/utils/cn";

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

export function WorkspaceBackLink({ className }: { className?: string } = {}) {
  const { t } = useTranslation();
  const location = useLocation();
  const state: unknown = location.state;
  const backTo =
    state && typeof state === "object" && "backTo" in state
      ? state.backTo
      : null;
  const isOverview =
    typeof backTo === "string" &&
    /^\/(coordinator|admin\/academic)(\?[^#]*)?(#action-center)?$/.test(backTo);
  const isMonitoring =
    typeof backTo === "string" &&
    /^\/(coordinator|admin\/academic)\/monitoring(\/(tasks|operations|learning|students))?(\?[^#]*)?(#[a-z-]+)?$/.test(
      backTo,
    );
  if (
    typeof backTo !== "string" ||
    (!isOverview &&
      !isMonitoring &&
      !/^\/(coordinator|admin\/academic)\/(programs|courses|classes)(\/\d+(\/(settings|setup|sessions|schedule|mentor|students))?)?(\?[^#]*)?(#[a-z-]+)?$/.test(
        backTo,
      ))
  )
    return null;
  const pathname = backTo.split(/[?#]/)[0];
  if (pathname === location.pathname) return null;
  const label = isOverview
    ? t("academic:navigation.overview")
    : isMonitoring
      ? t("academic:navigation.monitoring")
      : /^\/(coordinator|admin\/academic)\/programs\/\d+$/.test(pathname)
        ? t("academic:navigation.program")
        : /^\/(coordinator|admin\/academic)\/courses\/\d+$/.test(pathname)
          ? t("academic:navigation.course")
          : t("academic:navigation.results");
  return (
    <Link
      to={backTo}
      className={cn(
        "inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline",
        className !== undefined ? className : "mb-3",
      )}
    >
      <ArrowLeft size={14} aria-hidden="true" /> {label}
    </Link>
  );
}
