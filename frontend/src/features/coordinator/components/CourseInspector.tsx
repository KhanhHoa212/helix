import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import {
  academicLevel,
  academicStatus,
} from "@/features/coordinator/utils/academicMessage";
import { formatPercent, formatNumber } from "@/shared/i18n/formatting";
import { useTranslation } from "@/shared/i18n";
import InspectorDescription from "@/features/coordinator/components/InspectorDescription";
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Folder,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  User,
  X,
} from "lucide-react";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import ActionMenu from "@/components/common/ActionMenu";
import CourseAttendancePolicySection from "@/features/coordinator/components/CourseAttendancePolicySection";
import { ErrorState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import { courseReadiness } from "@/features/coordinator/components/courseReadiness";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { useWorkspaceSection } from "@/features/coordinator/hooks/useWorkspaceSection";
import type { CourseDetail } from "@/features/coordinator/types";

export interface CourseInspectorProps {
  courseId: number;
  onClose: () => void;
  onEdit: (course: CourseDetail) => void;
  onDuplicate: (course: CourseDetail) => void;
  onArchive: (course: CourseDetail) => void;
  onRestore: (course: CourseDetail) => void;
  onDelete: (course: CourseDetail) => void;
  onDeleteWithContents: (course: CourseDetail) => void;
  onCreateClass: (course: CourseDetail) => void;
  className?: string;
}

function CourseStatusPill({ status }: { status: string }) {
  let color = "bg-slate-100 text-slate-700 border-slate-200/80";
  let dot = "bg-slate-400";

  if (status === "Active") {
    color = "bg-emerald-50 text-emerald-800 border-emerald-200";
    dot = "bg-emerald-500";
  } else if (status === "Archived") {
    color = "bg-rose-50 text-rose-800 border-rose-200";
    dot = "bg-rose-500";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold leading-normal",
        color,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", dot)} />
      {academicStatus(status)}
    </span>
  );
}

function CourseInspectorSkeleton({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      className="animate-pulse flex flex-col gap-5 p-6"
      data-testid="course-inspector-skeleton"
    >
      <div className="flex items-center justify-between">
        <div className="h-5 w-24 bg-slate-200 rounded-full" />
        <button
          type="button"
          onClick={onClose}
          aria-label={t("academic:actions.closeInspector")}
          className="rounded-lg p-1 text-slate-500"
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
    </div>
  );
}

export default function CourseInspector({
  courseId,
  onClose,
  onEdit,
  onDuplicate,
  onArchive,
  onRestore,
  onDelete,
  onDeleteWithContents,
  onCreateClass,
  className,
}: CourseInspectorProps) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const canHardDelete = useCanHardDeleteAcademic();
  const canDeleteWithContents = useCanDeleteWithContents();
  const resource = useApiResource(
    (signal) => coursesApi.get(courseId, { signal }),
    [courseId],
    {
      queryKey: coordinatorQueryKeys.courses.detail(courseId),
      enabled: Number.isSafeInteger(courseId) && courseId > 0,
    },
  );
  useWorkspaceSection("classes", Boolean(resource.data));

  if (resource.loading) {
    return (
      <aside
        className={cn(
          "rounded-2xl border border-slate-200/90 bg-white shadow-[0_4px_20px_rgb(6,43,74,0.03)] overflow-hidden",
          className,
        )}
      >
        <CourseInspectorSkeleton onClose={onClose} />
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
            aria-label={t("academic:actions.close")}
          >
            <X size={16} />
          </button>
        </div>
        <ErrorState
          error={resource.error ?? { message: t("academic:courses.notFound") }}
          onRetry={resource.reload}
        />
      </aside>
    );
  }

  const course = resource.data;
  if (!course) return null;

  const readiness = courseReadiness(course);
  const canCreateClass =
    course.status !== "Archived" &&
    course.programStatus !== "Completed" &&
    course.programStatus !== "Archived";
  const progressPct =
    course.totalCapacity > 0
      ? Math.min(
          100,
          Math.round(
            (course.activeEnrollmentsCount / course.totalCapacity) * 100,
          ),
        )
      : 0;

  const actionMenuItems = [
    {
      label: t("academic:courses.duplicate"),
      icon: Copy,
      onSelect: () => onDuplicate(course),
    },
    ...(course.status !== "Archived"
      ? [
          {
            label: t("academic:courses.archive"),
            icon: Archive,
            tone: "danger" as const,
            divider: true,
            onSelect: () => onArchive(course),
          },
        ]
      : [
          {
            label: t("academic:courses.restore"),
            icon: RotateCcw,
            divider: true,
            disabled:
              course.programStatus === "Completed" ||
              course.programStatus === "Archived",
            onSelect: () => onRestore(course),
          },
        ]),
    ...(canHardDelete && course.classesCount === 0
      ? [
          {
            label: t("academic:actions.delete"),
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDelete(course),
          },
        ]
      : []),
    ...(offersDeleteWithContents(
      canDeleteWithContents,
      canHardDelete,
      course.classesCount > 0,
    )
      ? [
          {
            label: t("academic:deleteAll.menu.course"),
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDeleteWithContents(course),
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
      data-testid="course-inspector"
    >
      {/* ── 1. Identity & Actions ────────────────────────────────────────── */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <CourseStatusPill status={course.status} />
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {academicLevel(course.level)}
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
          {course.name}
        </h2>

        {/* Parent Program reference */}
        {course.programName && (
          <div className="flex items-center gap-1.5 text-xs text-slate-500">
            <Folder size={13} className="text-slate-400 shrink-0" />
            <span className="text-slate-400">
              {t("academic:fields.programPrefix")}
            </span>
            <AcademicEntityLink
              to={routes.program(course.programId)}
              className="min-w-0 inline-flex items-start gap-1 font-semibold text-brand-700 hover:text-brand-900 hover:underline"
              title={course.programName}
            >
              <span className="min-w-0 break-words">{course.programName}</span>
              <ArrowUpRight size={12} className="text-slate-400 shrink-0" />
            </AcademicEntityLink>
          </div>
        )}

        {/* Learning goal */}
        {course.goal ? (
          <div className="rounded-lg border-l-2 border-brand-300 bg-slate-50/70 py-1.5 px-2.5 text-xs">
            <span className="font-semibold text-slate-500 block text-[11px] uppercase tracking-wide">
              {t("academic:courses.goal")}
            </span>
            <p className="mt-0.5 whitespace-pre-line break-words text-slate-700 leading-relaxed">
              {course.goal}
            </p>
          </div>
        ) : (
          <p className="text-xs italic text-slate-400">
            {t("academic:courses.goalMissing")}
          </p>
        )}

        {/* Course description */}
        {course.description && (
          <InspectorDescription
            key={course.id + course.description}
            text={course.description}
          />
        )}

        {/* Primary Action Buttons: Edit course + Create class + ActionMenu */}
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onEdit(course)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-brand-950 shadow-sm transition-all hover:bg-slate-50 hover:border-slate-300"
          >
            <Pencil size={12} className="text-slate-500" />
            <span>{t("academic:courses.edit")}</span>
          </button>

          {course.status !== "Archived" && (
            <button
              type="button"
              onClick={() => onCreateClass(course)}
              disabled={!canCreateClass}
              title={
                !canCreateClass
                  ? t("academic:courses.newClassUnavailable")
                  : undefined
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent bg-brand-900 px-3 text-xs font-bold text-white shadow-sm transition-all hover:bg-brand-950 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus size={13} />
              <span>{t("academic:classes.create")}</span>
            </button>
          )}

          <div className="ml-auto">
            <ActionMenu
              label={t("academic:actions.actionsFor", { name: course.name })}
              items={actionMenuItems}
              size="sm"
            />
          </div>
        </div>
      </div>

      {/* ── 2. Delivery & Readiness Hub ──────────────────────────────────── */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col gap-3">
        <div className="grid grid-cols-2 divide-x divide-slate-200/80">
          {/* Col 1: Classes Count */}
          <div className="pr-3">
            <div className="text-[16px] font-black text-brand-950 tabular-nums">
              {formatNumber(course.classesCount)}
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {t("academic:courses.classesIn")}
            </div>
          </div>

          {/* Col 2: Enrollment / Capacity */}
          <div className="pl-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[16px] font-black text-brand-950 tabular-nums">
                {formatNumber(course.activeEnrollmentsCount)}{" "}
                <span className="text-[11px] font-normal text-slate-400">
                  / {course.totalCapacity || "—"}
                </span>
              </span>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                {course.totalCapacity > 0
                  ? formatPercent(progressPct / 100)
                  : "—"}
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {course.totalCapacity > 0
                ? t("academic:fields.enrolledShort")
                : t("academic:fields.noClassCapacity")}
            </div>
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-300",
              progressPct >= 90
                ? "bg-amber-500"
                : progressPct > 0
                  ? "bg-sky-500"
                  : "bg-slate-300",
            )}
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Readiness Status Line */}
        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200/70">
          <span className="font-medium text-slate-500">
            {readiness.closed
              ? t("academic:readiness.delivery")
              : readiness.preparing
                ? t("academic:readiness.preparing")
                : t("academic:readiness.title")}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 text-right text-[11.5px] font-medium",
              readiness.closed || readiness.preparing
                ? "text-slate-500"
                : readiness.hasGaps
                  ? "text-amber-800"
                  : "text-slate-600",
            )}
          >
            {!readiness.closed &&
              !readiness.hasGaps &&
              course.operationalClassesCount > 0 && (
                <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
              )}
            <span>{readiness.text}</span>
          </span>
        </div>

        {/* Context-aware Gap Links */}
        {readiness.hasGaps && (
          <div className="flex flex-wrap gap-3 text-xs font-semibold text-brand-700 pt-1 border-t border-slate-200/50">
            {readiness.preparing ? (
              <AcademicEntityLink
                to={`${routes.classes}?courseId=${course.id}`}
                className="hover:underline"
              >
                {t("academic:readiness.reviewPreparation")}
              </AcademicEntityLink>
            ) : (
              <>
                {course.classesMissingMentorCount > 0 && (
                  <AcademicEntityLink
                    to={`${routes.classes}?courseId=${course.id}&setupIssue=Mentor`}
                    className="hover:underline"
                  >
                    {t("academic:readiness.reviewMentors")}
                  </AcademicEntityLink>
                )}
                {course.classesMissingScheduleCount > 0 && (
                  <AcademicEntityLink
                    to={`${routes.classes}?courseId=${course.id}&setupIssue=Schedule`}
                    className="hover:underline"
                  >
                    {t("academic:readiness.reviewSchedules")}
                  </AcademicEntityLink>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ── 3. Attendance Policy Setting ─────────────────────────────────── */}
      <CourseAttendancePolicySection
        key={course.id}
        courseId={course.id}
        archived={course.status === "Archived"}
      />

      {/* ── 4. Classes in this course ────────────────────────────────────── */}
      <div id="classes" className="flex scroll-mt-24 flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("academic:courses.classesIn")}
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {formatNumber(course.classesCount)}
            </span>
          </div>
          {course.classesCount > 0 && (
            <AcademicEntityLink
              to={`${routes.classes}?courseId=${course.id}`}
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:text-brand-900 hover:underline"
            >
              {t("academic:fields.viewClasses", { count: course.classesCount })}
              <ArrowRight size={12} />
            </AcademicEntityLink>
          )}
        </div>

        {course.classesCount > course.classes.length && (
          <p className="text-xs text-slate-500">
            {t("academic:courses.showingClasses", {
              shown: course.classes.length,
              total: course.classesCount,
            })}
          </p>
        )}

        {course.classes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">
              {t("academic:courses.noClasses")}
            </p>
            {canCreateClass && (
              <button
                type="button"
                onClick={() => onCreateClass(course)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
              >
                <Plus size={13} />
                <span>{t("academic:courses.firstClass")}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80 bg-white overflow-hidden max-h-[300px] overflow-y-auto">
            {course.classes.map((cls) => (
              <div
                key={cls.id}
                className="group flex items-start justify-between gap-2 p-3 transition-colors hover:bg-slate-50/80"
              >
                <div className="min-w-0 flex-1">
                  <AcademicEntityLink
                    to={`${routes.class(cls.id)}?courseId=${course.id}`}
                    className="block break-words text-[13px] font-bold text-brand-950 hover:text-brand-700 hover:underline"
                  >
                    {cls.name}
                  </AcademicEntityLink>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    {/* Mentor tag */}
                    {cls.mentorName ? (
                      <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700">
                        <User size={12} className="text-slate-400 shrink-0" />
                        <span>{cls.mentorName}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                        {t("academic:fields.noMentor")}
                      </span>
                    )}

                    <ScheduleSummary
                      pattern={cls.schedulePattern?.trim()}
                      slots={cls.scheduleSlots}
                    />
                  </div>
                </div>

                {/* Seats count & Status */}
                <div className="text-right shrink-0">
                  <div className="text-[11.5px] font-bold text-brand-950 tabular-nums">
                    {formatNumber(cls.activeEnrollmentsCount)}{" "}
                    <span className="text-[10px] font-normal text-slate-400">
                      /{formatNumber(cls.capacity)} {t("academic:fields.seats")}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "inline-block mt-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded",
                      cls.status === "InProgress"
                        ? "bg-emerald-50 text-emerald-700"
                        : cls.status === "Upcoming"
                          ? "bg-sky-50 text-sky-700"
                          : cls.status === "Completed"
                            ? "bg-purple-50 text-purple-700"
                            : "bg-slate-100 text-slate-600",
                    )}
                  >
                    {academicStatus(cls.status)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
