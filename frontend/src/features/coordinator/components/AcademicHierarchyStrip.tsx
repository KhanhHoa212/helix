import { Link } from "react-router-dom";
import { BookOpen, ChevronRight, GraduationCap, Layers3 } from "lucide-react";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

export type AcademicTier = "programs" | "courses" | "classes";

interface AcademicHierarchyStripProps {
  activeTier: AcademicTier;
  scopedProgram?: { id: number; name: string } | null;
  scopedCourse?: { id: number; name: string } | null;
}

/**
 * Interactive 3-tier containment strip that visually communicates
 * Program (Tier 1) ⊃ Course (Tier 2) ⊃ Class (Tier 3) across every academic view.
 */
export function AcademicHierarchyStrip({
  activeTier,
  scopedProgram,
  scopedCourse,
}: AcademicHierarchyStripProps) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();

  const coursesTo = scopedProgram
    ? `${routes.courses}?programId=${scopedProgram.id}`
    : routes.courses;

  const classesTo = scopedCourse
    ? `${routes.classes}?courseId=${scopedCourse.id}`
    : scopedProgram
      ? `${routes.classes}?programId=${scopedProgram.id}`
      : routes.classes;

  const tiers = [
    {
      key: "programs" as const,
      badge: t("academic:hierarchy.tier1Badge"),
      title: t("academic:hierarchy.tier1"),
      subtitle: scopedProgram
        ? scopedProgram.name
        : t("academic:hierarchy.tier1Hint"),
      to: scopedProgram ? routes.program(scopedProgram.id) : routes.programs,
      icon: Layers3,
      activeBorder: "border-brand-300 bg-brand-50/70",
      activeIcon: "bg-brand-600 text-white",
      idleIcon: "bg-brand-50 text-brand-700",
      activeBadge: "text-brand-700",
    },
    {
      key: "courses" as const,
      badge: t("academic:hierarchy.tier2Badge"),
      title: t("academic:hierarchy.tier2"),
      subtitle: scopedCourse
        ? scopedCourse.name
        : t("academic:hierarchy.tier2Hint"),
      to: coursesTo,
      icon: BookOpen,
      activeBorder: "border-teal-400/70 bg-teal-500/10",
      activeIcon: "bg-teal-600 text-white",
      idleIcon: "bg-teal-500/12 text-teal-700",
      activeBadge: "text-teal-700",
    },
    {
      key: "classes" as const,
      badge: t("academic:hierarchy.tier3Badge"),
      title: t("academic:hierarchy.tier3"),
      subtitle: t("academic:hierarchy.tier3Hint"),
      to: classesTo,
      icon: GraduationCap,
      activeBorder: "border-emerald-400/70 bg-emerald-500/10",
      activeIcon: "bg-emerald-600 text-white",
      idleIcon: "bg-emerald-500/12 text-emerald-700",
      activeBadge: "text-emerald-700",
    },
  ];

  return (
    <nav
      aria-label={t("academic:hierarchy.aria")}
      className="grid grid-cols-1 gap-2 rounded-2xl border border-line bg-surface p-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:gap-1.5"
    >
      {tiers.map((tier, index) => {
        const Icon = tier.icon;
        const isActive = activeTier === tier.key;
        const isScopedParent =
          (tier.key === "programs" &&
            Boolean(scopedProgram) &&
            activeTier !== "programs") ||
          (tier.key === "courses" &&
            Boolean(scopedCourse) &&
            activeTier === "classes");

        return (
          <div key={tier.key} className="contents">
            <Link
              to={tier.to}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "group flex min-w-0 items-center gap-3 rounded-xl border px-3 py-2.5 no-underline transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600",
                isActive
                  ? tier.activeBorder
                  : "border-transparent hover:bg-surface-hover/60",
              )}
            >
              <span
                className={cn(
                  "grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-colors",
                  isActive ? tier.activeIcon : tier.idleIcon,
                )}
              >
                <Icon size={17} aria-hidden="true" />
              </span>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "text-xs font-semibold",
                      isActive ? tier.activeBadge : "text-ink-subtle",
                    )}
                  >
                    {tier.badge}
                  </span>
                  <span className="text-ink-subtle" aria-hidden="true">
                    ·
                  </span>
                  <span className="truncate text-sm font-bold text-ink">
                    {tier.title}
                  </span>
                </div>
                <p
                  className={cn(
                    "mt-0.5 truncate text-xs",
                    isScopedParent
                      ? "font-semibold text-brand-700"
                      : "text-ink-muted",
                  )}
                  title={tier.subtitle}
                >
                  {tier.subtitle}
                </p>
              </div>
            </Link>

            {index < tiers.length - 1 ? (
              <div
                aria-hidden="true"
                className="hidden shrink-0 place-items-center text-ink-subtle sm:grid"
              >
                <ChevronRight size={16} />
              </div>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
