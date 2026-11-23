import { useTranslation } from "@/shared/i18n";
import { Link } from "react-router-dom";
import {
  CalendarDays,
  Activity,
  FileEdit,
  ArrowRight,
  GraduationCap,
} from "lucide-react";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import type { CoordinatorOverview } from "@/features/coordinator/types";
import { cn } from "@/shared/utils/cn";

const shortcuts = [
  {
    key: "timetable",
    label: "timetable",
    description: "timetableHelp",
    to: coordinatorRoutes.sessions,
    icon: CalendarDays,
    iconStyle: "bg-sky-50 text-sky-700 ring-sky-700/10 group-hover:bg-sky-100",
  },
  {
    key: "classes",
    label: "classes",
    description: "classesHelp",
    to: coordinatorRoutes.classes,
    icon: GraduationCap,
    iconStyle:
      "bg-emerald-50 text-emerald-700 ring-emerald-700/10 group-hover:bg-emerald-100",
  },
  {
    key: "monitoring",
    label: "monitoring",
    description: "monitoringHelp",
    to: coordinatorRoutes.monitoring,
    icon: Activity,
    iconStyle:
      "bg-indigo-50 text-indigo-700 ring-indigo-700/10 group-hover:bg-indigo-100",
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
    <div className="space-y-6">
      <section
        aria-label={t("overview:quick")}
        className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
      >
        <h2 className="text-base font-bold tracking-tight text-brand-950">
          {t("overview:quick")}
        </h2>
        <p className="mt-1 text-xs text-slate-500">{t("overview:quickHelp")}</p>

        <nav aria-label={t("overview:shortcuts")} className="mt-4">
          <ul className="space-y-2.5">
            {shortcuts.map(
              ({ key, label, description, to, icon: Icon, iconStyle }) => (
                <li key={key}>
                  <Link
                    to={to}
                    aria-labelledby={`quick-${key}-title`}
                    aria-describedby={`quick-${key}-description`}
                    className="group flex min-h-[68px] w-full items-center gap-3 rounded-xl border border-slate-200/90 bg-slate-50/50 px-3.5 py-3 transition-[background-color,border-color,box-shadow] duration-150 hover:border-sky-300 hover:bg-white hover:shadow-[0_2px_8px_rgb(6,43,74,0.05)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                  >
                    <span
                      className={cn(
                        "grid h-9 w-9 shrink-0 place-items-center rounded-xl ring-1 transition-colors duration-150",
                        iconStyle,
                      )}
                    >
                      <Icon size={17} aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        id={`quick-${key}-title`}
                        className="block text-[13px] font-bold text-brand-950"
                      >
                        {t(`overview:${label}`)}
                      </span>
                      <span
                        id={`quick-${key}-description`}
                        className="mt-0.5 block text-xs leading-relaxed text-slate-500"
                      >
                        {t(`overview:${description}`)}
                      </span>
                    </span>
                    <ArrowRight
                      size={15}
                      className="shrink-0 text-slate-400 transition-colors group-hover:text-brand-900"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>
      </section>

      {/* 2. Program Preparation (Draft classes) */}
      <section
        aria-label={t("overview:prepAria")}
        className="rounded-[22px] border border-slate-200/90 bg-white p-5 shadow-[0_4px_20px_rgb(6,43,74,0.03)] sm:p-6"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-slate-100 text-slate-700 ring-1 ring-slate-700/10">
              <FileEdit size={15} aria-hidden="true" />
            </span>
            <h2 className="text-sm font-bold tracking-tight text-brand-950">
              {t("overview:preparation")}
            </h2>
          </div>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
            {t("overview:draftCount", { count: prepCount })}
          </span>
        </div>

        <p className="mt-1.5 text-xs text-slate-500">
          {t("overview:preparationHelp")}
        </p>

        {prepItems.length === 0 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
            {t("overview:noPreparation")}
          </p>
        ) : (
          <div className="mt-3.5 divide-y divide-slate-100">
            {prepItems.slice(0, 3).map((item) => (
              <div key={item.classId} className="py-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <Link
                    to={`${coordinatorRoutes.classSetup(item.classId)}#${
                      item.missingMentor || item.mentorUnavailable
                        ? "mentor"
                        : item.missingPeriod
                          ? "period"
                          : "schedule"
                    }`}
                    className="font-bold text-slate-900 hover:text-brand-700 hover:underline line-clamp-1"
                  >
                    {item.className}
                  </Link>
                  <span className="shrink-0 text-[11px] text-brand-700 font-semibold hover:underline">
                    {t("overview:setupArrow")}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                  {item.programName}
                </p>
              </div>
            ))}

            <div className="pt-2.5">
              <Link
                to={coordinatorRoutes.programs}
                className="text-xs font-semibold text-brand-700 hover:underline block text-right"
              >
                {t("overview:programsArrow")}
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
