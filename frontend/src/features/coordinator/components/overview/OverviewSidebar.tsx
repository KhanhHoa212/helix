import { useTranslation } from "@/shared/i18n";
import { Link } from "react-router-dom";
import {
  Activity,
  FileEdit,
  GraduationCap,
  Layers3,
  BookOpen,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CoordinatorOverview } from "@/features/coordinator/types";

const shortcuts = [
  {
    key: "programs",
    titleKey: "academic:programs.title",
    to: coordinatorRoutes.programs,
    icon: Layers3,
    iconTone: "bg-brand-50 text-brand-700",
  },
  {
    key: "courses",
    titleKey: "academic:courses.title",
    to: coordinatorRoutes.courses,
    icon: BookOpen,
    iconTone: "bg-teal-500/12 text-teal-700",
  },
  {
    key: "classes",
    titleKey: "academic:classWorkspace.title",
    to: coordinatorRoutes.classes,
    icon: GraduationCap,
    iconTone: "bg-emerald-500/12 text-emerald-700",
  },
  {
    key: "monitoring",
    titleKey: "overview:monitoring",
    to: coordinatorRoutes.monitoring,
    icon: Activity,
    iconTone: "bg-sky-500/12 text-sky-700",
  },
] as const;

export function OverviewSidebar({
  overview,
}: {
  overview: CoordinatorOverview | null | undefined;
}) {
  const { t } = useTranslation();
  const prepItems = overview?.preparation || [];
  const prepCount = overview?.preparationClassesCount || 0;

  return (
    <div className="grid gap-5">
      {/* 1. Compact 2x2 Quick Shortcuts — zero verbose prose */}
      <section
        aria-label={t("overview:quick")}
        className="min-w-0 rounded-2xl border border-line bg-surface p-5"
      >
        <h2 className="mb-3 text-base font-semibold text-ink">
          {t("overview:quick")}
        </h2>

        <nav aria-label={t("overview:shortcuts")}>
          <ul className="grid grid-cols-2 gap-2.5">
            {shortcuts.map(({ key, titleKey, to, icon: Icon, iconTone }) => (
              <li key={key}>
                <Link
                  to={to}
                  className="group flex min-w-0 items-center gap-2.5 rounded-xl border border-line bg-surface-muted/35 px-3 py-2.5 text-ink no-underline transition-colors hover:border-brand-300 hover:bg-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${iconTone}`}
                  >
                    <Icon size={16} aria-hidden="true" />
                  </span>
                  <span className="truncate text-sm font-semibold text-ink group-hover:text-brand-700">
                    {t(titleKey)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>

      {/* 2. Draft Program Preparation — only shown when drafts exist (no empty noise block) */}
      {prepItems.length > 0 ? (
        <section
          aria-label={t("overview:prepAria")}
          className="min-w-0 rounded-2xl border border-line bg-surface p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileEdit
                size={16}
                className="text-ink-muted"
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-ink">
                {t("overview:preparation")}
              </h2>
            </div>
            <span className="text-xs font-semibold tabular-nums text-ink-muted">
              {t("overview:draftCount", { count: prepCount })}
            </span>
          </div>

          <div className="mt-3 divide-y divide-line/60 border-t border-line/60">
            {prepItems.slice(0, 3).map((item) => (
              <Link
                key={item.classId}
                to={`${coordinatorRoutes.classSetup(item.classId)}#${
                  item.missingMentor || item.mentorUnavailable
                    ? "mentor"
                    : item.missingPeriod
                      ? "period"
                      : "schedule"
                }`}
                className="group flex items-center justify-between gap-3 py-2.5 no-underline transition-colors hover:bg-surface-hover/50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink group-hover:text-brand-700">
                    {item.className}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    {item.programName}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-brand-700">
                  {t("overview:setupArrow")}
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
