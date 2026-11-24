import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import { formatNumber } from "@/shared/i18n/formatting";
import { academicLevel } from "@/features/coordinator/utils/academicMessage";
import { useTranslation } from "@/shared/i18n";
import InspectorDescription from "@/features/coordinator/components/InspectorDescription";
import {
  Archive,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import ActionMenu from "@/components/common/ActionMenu";
import { ErrorState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { StatusBadge } from "@/components/ui";
import { ProgramStatusBadge } from "@/features/coordinator/components/ProgramStatusBadge";
import AcademicPeriodHint from "@/features/coordinator/components/AcademicPeriodHint";
import { useWorkspaceSection } from "@/features/coordinator/hooks/useWorkspaceSection";
import type { ProgramDetail } from "@/features/coordinator/types";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { useLocation } from "react-router-dom";

export interface ProgramInspectorProps {
  programId: number;
  onClose: () => void;
  onEdit: (program: ProgramDetail) => void;
  onDuplicate: (program: ProgramDetail) => void;
  onArchive: (program: ProgramDetail) => void;
  onRestore: (program: ProgramDetail) => void;
  onDelete: (program: ProgramDetail) => void;
  onDeleteWithContents: (program: ProgramDetail) => void;
  onAddCourse: (program: ProgramDetail) => void;
  className?: string;
}

function InspectorSkeleton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      className="animate-pulse flex flex-col gap-5 p-6"
      data-testid="inspector-skeleton"
    >
      <div className="flex items-center justify-between">
        <div className="h-5 w-24 bg-slate-200 rounded-full" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("academic:actions.closeInspector")}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
        >
          <X size={16} />
        </button>
      </div>
      <div className="space-y-2">
        <div className="h-6 w-3/4 bg-slate-200 rounded" />
        <div className="h-4 w-full bg-slate-200 rounded" />
      </div>
      <div className="h-20 bg-slate-100 rounded-xl" />
      <div className="space-y-3 pt-2">
        <div className="h-4 w-1/3 bg-slate-200 rounded" />
        <div className="h-10 bg-slate-100 rounded" />
        <div className="h-10 bg-slate-100 rounded" />
      </div>
      <div className="h-10 bg-slate-200 rounded-xl mt-4" />
    </div>
  );
}

export default function ProgramInspector({
  programId,
  onClose,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
  onDelete,
  onDeleteWithContents,
  onAddCourse,
  className,
}: ProgramInspectorProps) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const canHardDelete = useCanHardDeleteAcademic();
  const canDeleteWithContents = useCanDeleteWithContents();
  const location = useLocation();
  const resource = useApiResource(
    (signal) => programsApi.get(programId, { signal }),
    [programId],
    {
      queryKey: coordinatorQueryKeys.programs.detail(programId),
      enabled: Number.isSafeInteger(programId) && programId > 0,
    },
  );
  useWorkspaceSection("courses", Boolean(resource.data));

  if (resource.loading) {
    return (
      <aside
        className={cn(
          "rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_20px_rgb(6,43,74,0.03)] overflow-hidden",
          className,
        )}
      >
        <InspectorSkeleton onClose={onClose} />
      </aside>
    );
  }

  if (resource.error || !resource.data) {
    return (
      <aside
        className={cn(
          "rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_4px_20px_rgb(6,43,74,0.03)]",
          className,
        )}
      >
        <div className="flex justify-end mb-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label={t("academic:actions.closeInspector")}
          >
            <X size={16} />
          </button>
        </div>
        <ErrorState
          error={resource.error ?? { message: t("academic:programs.notFound") }}
          onRetry={resource.reload}
        />
      </aside>
    );
  }

  const program = resource.data;

  let period = t("academic:period.notSet");
  if (program.startDate && program.endDate) {
    period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
  } else if (program.startDate) {
    period = t("academic:period.from", { date: formatDate(program.startDate) });
  } else if (program.endDate) {
    period = t("academic:period.until", { date: formatDate(program.endDate) });
  }

  const totalGaps =
    program.classesMissingMentorCount + program.classesMissingScheduleCount;
  const preparing = program.status === "Draft";
  const setupRelevant = preparing || program.status === "Active";
  const visibleCourses = program.courses.slice(0, 5);

  const actionMenuItems = [
    {
      label: t("academic:programs.duplicate"),
      icon: Copy,
      onSelect: () => onDuplicate(program),
    },
    ...(program.status !== "Archived"
      ? [
          {
            label: t("academic:programs.archive"),
            icon: Archive,
            tone: "danger" as const,
            divider: true,
            onSelect: () => onArchive(program),
          },
        ]
      : [
          {
            label: t("academic:programs.restore"),
            icon: RotateCcw,
            divider: true,
            onSelect: () => onRestore(program),
          },
        ]),
    ...(canHardDelete && (program.coursesCount ?? program.courses.length) === 0
      ? [
          {
            label: t("academic:actions.delete"),
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDelete(program),
          },
        ]
      : []),
    ...(offersDeleteWithContents(
      canDeleteWithContents,
      canHardDelete,
      (program.coursesCount ?? program.courses.length) > 0,
    )
      ? [
          {
            label: t("academic:deleteAll.menu.program"),
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDeleteWithContents(program),
          },
        ]
      : []),
  ];

  return (
    <aside
      className={cn(
        "rounded-2xl border border-slate-200/90 bg-white p-5 lg:p-6 shadow-[0_4px_20px_rgb(6,43,74,0.03)] flex flex-col gap-5",
        className,
      )}
      data-testid="program-inspector"
    >
      {/* ── 1. Identity & Actions ────────────────────────────────────────── */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ProgramStatusBadge status={program.status} />
            <AcademicPeriodHint
              progress={program.timeProgress}
              status={program.status}
            />
            <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-600">
              <CalendarClock size={13} className="text-slate-400 shrink-0" />
              {period}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            title={t("academic:actions.closeInspector")}
            aria-label={t("academic:actions.closeInspector")}
          >
            <X size={16} />
          </button>
        </div>

        <h2 className="text-[18px] font-extrabold text-brand-950 leading-snug tracking-tight">
          {program.name}
        </h2>

        {program.description ? (
          <InspectorDescription
            key={program.id + program.description}
            text={program.description}
          />
        ) : null}

        <div className="mt-1 flex items-center gap-2">
          {program.status !== "Archived" && (
            <button
              type="button"
              onClick={() => onEdit(program)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-brand-950 shadow-sm transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <Pencil size={12} className="text-slate-500" />
              <span>{t("academic:programs.edit")}</span>
            </button>
          )}
          <ActionMenu
            label={t("academic:actions.actionsFor", { name: program.name })}
            items={actionMenuItems}
            size="sm"
            triggerClassName="h-8 w-8 rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-50 hover:text-slate-800 hover:border-slate-300 shadow-sm"
          />
        </div>
      </div>

      {/* ── 2. Structure & Capacity Strip (Clean Flat Section) ─────────── */}
      <div className="flex flex-col gap-3 py-3 border-y border-slate-100">
        <div className="grid grid-cols-3 divide-x divide-slate-100">
          <div className="pr-3">
            <div className="text-[15px] font-black text-brand-950 tabular-nums">
              {program.coursesCount ?? program.courses.length}
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {t("academic:courses.title")}
            </div>
          </div>
          <div className="px-3">
            <div className="text-[15px] font-black text-brand-950 tabular-nums">
              {formatNumber(program.classesCount)}
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {t("academic:fields.classes")}
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[15px] font-black text-brand-950 tabular-nums">
              {formatNumber(program.activeEnrollmentsCount)}{" "}
              <span className="text-[11px] font-normal text-slate-400">
                / {formatNumber(program.totalCapacity)}
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {t("academic:fields.enrolledCapacity")}
            </div>
          </div>
        </div>

        {/* Setup readiness status line */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
          {!setupRelevant ? (
            <span className="text-slate-500">
              {t("academic:readiness.closed")}
            </span>
          ) : program.classesCount === 0 ? (
            <span className="text-slate-400 italic text-[11.5px]">
              {program.status === "Draft"
                ? t("academic:readiness.planning")
                : t("academic:readiness.noClassesCreated")}
            </span>
          ) : totalGaps > 0 ? (
            <>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 font-semibold text-[11.5px]",
                  preparing ? "text-slate-600" : "text-amber-700",
                )}
              >
                <span>
                  {preparing && t("academic:readiness.preparationPrefix")}
                  {program.classesMissingMentorCount > 0 &&
                  program.classesMissingScheduleCount > 0
                    ? t("academic:readiness.mentor", {
                        count: program.classesMissingMentorCount,
                      }) +
                      " · " +
                      t("academic:readiness.schedule", {
                        count: program.classesMissingScheduleCount,
                      })
                    : program.classesMissingMentorCount > 0
                      ? t("academic:readiness.mentorReview", {
                          count: program.classesMissingMentorCount,
                        })
                      : t("academic:readiness.scheduleReview", {
                          count: program.classesMissingScheduleCount,
                        })}
                </span>
              </span>
              <div className="flex shrink-0 flex-col items-end gap-1 text-[11.5px] font-bold text-brand-700">
                {preparing ? (
                  <AcademicEntityLink
                    to={`${routes.classes}?programId=${program.id}`}
                    className="whitespace-nowrap hover:underline"
                  >
                    {t("academic:readiness.reviewPreparation")}
                  </AcademicEntityLink>
                ) : (
                  <>
                    {program.classesMissingMentorCount > 0 && (
                      <AcademicEntityLink
                        to={`${routes.classes}?programId=${program.id}&setupIssue=Mentor`}
                        className="whitespace-nowrap hover:underline"
                      >
                        {t("academic:readiness.reviewMentors")}
                      </AcademicEntityLink>
                    )}
                    {program.classesMissingScheduleCount > 0 && (
                      <AcademicEntityLink
                        to={`${routes.classes}?programId=${program.id}&setupIssue=Schedule`}
                        className="whitespace-nowrap hover:underline"
                      >
                        {t("academic:readiness.reviewSchedules")}
                      </AcademicEntityLink>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 text-[11.5px]">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <span>{t("academic:readiness.none")}</span>
            </span>
          )}
        </div>

        {/* ── Context-Aware Next Actions ── */}
        {(program.coursesCount ?? program.courses.length) === 0 ? (
          program.status !== "Archived" &&
          program.status !== "Completed" && (
            <button
              type="button"
              onClick={() => onAddCourse(program)}
              className="mt-1 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-brand-300 bg-brand-50/60 text-xs font-bold text-brand-800 transition-all hover:bg-brand-100 hover:border-brand-400"
            >
              <Plus size={14} />
              <span>{t("academic:programs.addFirstCourse")}</span>
            </button>
          )
        ) : program.classesCount > 0 ? (
          <div className="flex flex-col gap-2 pt-1">
            <AcademicEntityLink
              to={`${routes.classes}?programId=${program.id}`}
              className="group flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-brand-950 shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <span>
                {t("academic:fields.viewClasses", {
                  count: program.classesCount,
                })}
              </span>
              <ArrowRight
                size={14}
                className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-950"
                aria-hidden="true"
              />
            </AcademicEntityLink>

            {routes.base === "/coordinator" && (
              <AcademicEntityLink
                to={`${coordinatorRoutes.sessions}?programId=${program.id}&programName=${encodeURIComponent(program.name)}&returnTo=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
                className="group flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-brand-950 shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
              >
                <span>{t("academic:programs.timetable")}</span>
                <ArrowRight
                  size={14}
                  className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-950"
                  aria-hidden="true"
                />
              </AcademicEntityLink>
            )}
          </div>
        ) : setupRelevant ? (
          <p className="text-xs text-slate-600">
            {t("academic:programs.createClassHelp")}
          </p>
        ) : null}
      </div>

      {/* ── 3. Courses in Program (Divided Rows - NO Box-in-Box) ───────────── */}
      <div id="courses" className="flex scroll-mt-24 flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            {t("academic:programs.coursesIn")}
          </span>
          {program.status !== "Archived" && program.status !== "Completed" && (
            <button
              type="button"
              onClick={() => onAddCourse(program)}
              className="inline-flex items-center gap-1 text-[11.5px] font-bold text-brand-700 hover:text-brand-900 hover:underline"
            >
              <Plus size={12} />
              <span>{t("academic:programs.addCourse")}</span>
            </button>
          )}
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {(program.coursesCount ?? program.courses.length) === 0 ? (
            <div className="py-4 text-center text-xs text-slate-400">
              {t("academic:programs.noCourses")}
            </div>
          ) : (
            visibleCourses.map((course) => {
              const courseGaps =
                course.classesMissingMentorCount +
                course.classesMissingScheduleCount;

              return (
                <AcademicEntityLink
                  key={course.id}
                  // Keep the program scope: the course page lists only this program's courses.
                  to={`${routes.course(course.id)}?programId=${program.id}`}
                  className="group flex items-center justify-between py-2.5 transition-all hover:pl-1"
                >
                  <div className="min-w-0 pr-3">
                    <div className="text-[13px] font-bold text-brand-950 transition-colors group-hover:text-brand-700 break-words">
                      {course.name}
                    </div>
                    {course.status === "Archived" && (
                      <StatusBadge status="Archived" variant="dot" />
                    )}
                    <div className="mt-0.5 text-[11.5px] text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span>{academicLevel(course.level)}</span>
                      <span className="text-slate-300">·</span>
                      <span>
                        {t("academic:fields.classCount", {
                          count: course.classesCount,
                        })}
                      </span>
                      {setupRelevant &&
                        course.status === "Active" &&
                        courseGaps > 0 && (
                          <>
                            <span className="text-slate-300">·</span>
                            <span
                              className={cn(
                                "font-semibold",
                                preparing ? "text-slate-600" : "text-amber-800",
                              )}
                            >
                              {course.classesMissingMentorCount > 0 &&
                              course.classesMissingScheduleCount > 0
                                ? t("academic:readiness.mentor", {
                                    count: course.classesMissingMentorCount,
                                  }) +
                                  " · " +
                                  t("academic:readiness.schedule", {
                                    count: course.classesMissingScheduleCount,
                                  })
                                : course.classesMissingMentorCount > 0
                                  ? t("academic:readiness.mentorReview", {
                                      count: course.classesMissingMentorCount,
                                    })
                                  : t("academic:readiness.scheduleReview", {
                                      count: course.classesMissingScheduleCount,
                                    })}
                            </span>
                          </>
                        )}
                    </div>
                  </div>
                  <ArrowRight
                    size={14}
                    className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-700"
                    aria-hidden="true"
                  />
                </AcademicEntityLink>
              );
            })
          )}
        </div>
      </div>

      {/* ── 4. Operational Gateways ───────────────────────────────────────── */}
      {(program.coursesCount ?? program.courses.length) >
        visibleCourses.length && (
        <AcademicEntityLink
          to={`${routes.courses}?programId=${program.id}`}
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          {t("academic:programs.showingCourses", {
            shown: visibleCourses.length,
            total: program.coursesCount ?? program.courses.length,
          })}
        </AcademicEntityLink>
      )}

      <div className="border-t border-slate-100 pt-3 text-xs">
        <h4 className="font-semibold text-slate-500 mb-2.5">
          {t("academic:programs.information")}
        </h4>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-slate-600">
          <dt className="text-slate-400 font-medium">
            {t("academic:programs.coordinator")}
          </dt>
          <dd className="break-words font-semibold text-slate-700">
            {program.coordinatorName || t("academic:fields.notAssigned")}
          </dd>
          <dt className="text-slate-400 font-medium">
            {t("academic:programs.reference")}
          </dt>
          <dd className="break-words text-slate-700">
            {program.hopeSchoolLink || t("academic:fields.notSet")}
          </dd>
        </dl>
      </div>
    </aside>
  );
}
