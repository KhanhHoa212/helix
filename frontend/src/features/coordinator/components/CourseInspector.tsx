import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  User,
  Users,
  X,
} from "lucide-react";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import ActionMenu from "@/components/common/ActionMenu";
import CourseAttendancePolicySection from "@/features/coordinator/components/CourseAttendancePolicySection";
import { ErrorState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorRoutes } from "@/features/coordinator/routes";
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
      {status}
    </span>
  );
}

function CourseInspectorSkeleton({ onClose }: { onClose: () => void }) {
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
          aria-label="Close inspector panel"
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
  onCreateClass,
  className,
}: CourseInspectorProps) {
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
            aria-label="Close inspector"
          >
            <X size={16} />
          </button>
        </div>
        <ErrorState
          error={resource.error ?? { message: "Course not found." }}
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
      label: "Duplicate course",
      icon: Copy,
      onSelect: () => onDuplicate(course),
    },
    ...(course.status !== "Archived"
      ? [
          {
            label: "Archive course",
            icon: Archive,
            tone: "danger" as const,
            divider: true,
            onSelect: () => onArchive(course),
          },
        ]
      : [
          {
            label: "Restore course",
            icon: RotateCcw,
            divider: true,
            disabled:
              course.programStatus === "Completed" ||
              course.programStatus === "Archived",
            onSelect: () => onRestore(course),
          },
        ]),
    ...(course.classesCount === 0
      ? [
          {
            label: "Delete permanently",
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDelete(course),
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
              {course.level}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            title="Close inspector panel"
            aria-label="Close inspector panel"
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
            <span className="text-slate-400">Program:</span>
            <AcademicEntityLink
              to={coordinatorRoutes.program(course.programId)}
              className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:text-brand-900 hover:underline"
            >
              <span>{course.programName}</span>
              <ArrowUpRight size={12} className="text-slate-400" />
            </AcademicEntityLink>
          </div>
        )}

        <div className="text-xs">
          <p className="font-semibold text-slate-500">Learning goal</p>
          <p className="mt-1 whitespace-pre-line break-words leading-relaxed text-slate-700">
            {course.goal || "Learning goal not set."}
          </p>
        </div>
        {course.description && (
          <details className="text-xs text-slate-500">
            <summary className="cursor-pointer font-semibold">
              Course description
            </summary>
            <p className="mt-2 whitespace-pre-line break-words leading-relaxed">
              {course.description}
            </p>
          </details>
        )}

        {/* Primary Action Buttons */}
        <div className="mt-1 flex items-center gap-2">
          {course.status !== "Archived" && (
            <button
              type="button"
              onClick={() => onEdit(course)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-brand-950 shadow-sm transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <Pencil size={12} className="text-slate-500" />
              <span>Edit course</span>
            </button>
          )}

          {course.status !== "Archived" && (
            <button
              type="button"
              onClick={() => onCreateClass(course)}
              disabled={!canCreateClass}
              title={
                !canCreateClass
                  ? "New classes require an active course in a Draft or Active program."
                  : undefined
              }
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-transparent bg-brand-900 px-3 text-xs font-bold text-white shadow-sm transition-all hover:bg-brand-950 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Plus size={13} />
              <span>Create class</span>
            </button>
          )}

          <div className="ml-auto">
            <ActionMenu
              label={`Actions for ${course.name}`}
              items={actionMenuItems}
              size="sm"
            />
          </div>
        </div>
      </div>

      {/* ── 2. Delivery & Readiness Metrics ──────────────────────────────── */}
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 flex flex-col gap-3">
        <div className="grid grid-cols-2 divide-x divide-slate-200/80">
          {/* Col 1: Classes Count */}
          <div className="pr-3">
            <div className="text-[16px] font-black text-brand-950 tabular-nums">
              {course.classesCount}
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              {course.classesCount === 1
                ? "Class in course"
                : "Classes in course"}
            </div>
          </div>

          {/* Col 2: Enrollment / Capacity */}
          <div className="pl-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[16px] font-black text-brand-950 tabular-nums">
                {course.activeEnrollmentsCount}{" "}
                <span className="text-[11px] font-normal text-slate-400">
                  / {course.totalCapacity}
                </span>
              </span>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                {progressPct}%
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              Enrolled / capacity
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

        {/* Readiness Status */}
        <div className="flex items-center justify-between text-xs pt-1.5 border-t border-slate-200/70">
          <span className="font-medium text-slate-500">
            {readiness.closed
              ? "Delivery"
              : readiness.preparing
                ? "Preparation"
                : "Mentor & schedule"}
          </span>
          <span
            className={cn(
              "text-right text-[11.5px] font-medium",
              readiness.hasGaps && !readiness.preparing
                ? "text-amber-800"
                : "text-slate-600",
            )}
          >
            {readiness.text}
          </span>
        </div>
      </div>

      {readiness.hasGaps && (
        <div className="flex flex-wrap gap-3 text-xs font-semibold text-brand-700">
          {readiness.preparing ? (
            <AcademicEntityLink
              to={`${coordinatorRoutes.classes}?courseId=${course.id}`}
              className="hover:underline"
            >
              Review preparation →
            </AcademicEntityLink>
          ) : (
            <>
              {course.classesMissingMentorCount > 0 && (
                <AcademicEntityLink
                  to={`${coordinatorRoutes.classes}?courseId=${course.id}&setupIssue=Mentor`}
                  className="hover:underline"
                >
                  Review mentors →
                </AcademicEntityLink>
              )}
              {course.classesMissingScheduleCount > 0 && (
                <AcademicEntityLink
                  to={`${coordinatorRoutes.classes}?courseId=${course.id}&setupIssue=Schedule`}
                  className="hover:underline"
                >
                  Review schedules →
                </AcademicEntityLink>
              )}
            </>
          )}
        </div>
      )}
      <CourseAttendancePolicySection
        key={course.id}
        courseId={course.id}
        archived={course.status === "Archived"}
      />

      {/* ── 3. Classes in this course ────────────────────────────────────── */}
      <div id="classes" className="flex scroll-mt-24 flex-col gap-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Classes in course
            </h3>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-700">
              {course.classesCount}
            </span>
          </div>
        </div>

        {course.classesCount > course.classes.length && (
          <p className="text-xs text-slate-500">
            Showing {course.classes.length} of {course.classesCount} classes.
            Open the class workspace for the full list.
          </p>
        )}
        {course.classes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-4 text-center">
            <p className="text-xs text-slate-500">
              No classes under this course yet.
            </p>
            {canCreateClass && (
              <button
                type="button"
                onClick={() => onCreateClass(course)}
                className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:underline"
              >
                <Plus size={13} />
                <span>Create first class</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2 max-h-[300px] overflow-y-auto pr-0.5">
            {course.classes.map((cls) => {
              return (
                <div
                  key={cls.id}
                  className="group rounded-xl border border-slate-200/90 bg-white p-3 transition-all hover:border-slate-300 hover:shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <AcademicEntityLink
                        to={`${coordinatorRoutes.class(cls.id)}?courseId=${course.id}`}
                        className="block break-words text-[13px] font-bold text-brand-950 hover:text-brand-700 hover:underline"
                      >
                        {cls.name}
                      </AcademicEntityLink>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        {/* Mentor tag */}
                        {cls.mentorName ? (
                          <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-slate-700">
                            <User
                              size={12}
                              className="text-slate-400 shrink-0"
                            />
                            <span>{cls.mentorName}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10.5px] font-medium text-slate-600">
                            No mentor
                          </span>
                        )}

                        <ScheduleSummary
                          pattern={cls.schedulePattern?.trim()}
                          slots={cls.scheduleSlots}
                        />
                      </div>
                    </div>

                    {/* Seats count */}
                    <div className="text-right shrink-0">
                      <div className="text-[11.5px] font-bold text-brand-950 tabular-nums">
                        {cls.activeEnrollmentsCount}{" "}
                        <span className="text-[10px] font-normal text-slate-400">
                          /{cls.capacity} seats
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
                        {cls.status}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── 4. Deep link to Class Workspace ─────────────────────────────── */}
      <div className="pt-2 border-t border-slate-100">
        <AcademicEntityLink
          to={`${coordinatorRoutes.classes}?courseId=${course.id}`}
          className="flex items-center justify-between rounded-xl bg-slate-50 hover:bg-slate-100 px-3.5 py-2.5 text-xs font-bold text-slate-700 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Users size={14} className="text-slate-400" />
            <span>
              View all {course.classesCount}{" "}
              {course.classesCount === 1 ? "class" : "classes"}
            </span>
          </span>
          <ArrowRight size={14} className="text-slate-400" />
        </AcademicEntityLink>
      </div>
    </aside>
  );
}
