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
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import { StatusBadge } from "@/components/ui";
import { ProgramStatusBadge } from "@/features/coordinator/components/ProgramStatusBadge";
import AcademicPeriodHint from "@/features/coordinator/components/AcademicPeriodHint";
import { useWorkspaceSection } from "@/features/coordinator/hooks/useWorkspaceSection";
import type { ProgramDetail } from "@/features/coordinator/types";
import { useLocation } from "react-router-dom";

export interface ProgramInspectorProps {
  programId: number;
  onClose: () => void;
  onEdit: (program: ProgramDetail) => void;
  onDuplicate: (program: ProgramDetail) => void;
  onArchive: (program: ProgramDetail) => void;
  onRestore: (program: ProgramDetail) => void;
  onDelete: (program: ProgramDetail) => void;
  onAddCourse: (program: ProgramDetail) => void;
  className?: string;
}

function InspectorSkeleton({ onClose }: { onClose: () => void }) {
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
          aria-label="Close inspector panel"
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
  onAddCourse,
  className,
}: ProgramInspectorProps) {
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
            aria-label="Close inspector panel"
          >
            <X size={16} />
          </button>
        </div>
        <ErrorState
          error={resource.error ?? { message: "Program not found." }}
          onRetry={resource.reload}
        />
      </aside>
    );
  }

  const program = resource.data;

  let period = "Period not set";
  if (program.startDate && program.endDate) {
    period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
  } else if (program.startDate) {
    period = `From ${formatDate(program.startDate)}`;
  } else if (program.endDate) {
    period = `Until ${formatDate(program.endDate)}`;
  }

  const totalGaps =
    program.classesMissingMentorCount + program.classesMissingScheduleCount;
  const preparing = program.status === "Draft";
  const setupRelevant = preparing || program.status === "Active";
  const visibleCourses = program.courses.slice(0, 5);

  const actionMenuItems = [
    {
      label: "Duplicate program",
      icon: Copy,
      onSelect: () => onDuplicate(program),
    },
    ...(program.status !== "Archived"
      ? [
          {
            label: "Archive program",
            icon: Archive,
            tone: "danger" as const,
            divider: true,
            onSelect: () => onArchive(program),
          },
        ]
      : [
          {
            label: "Restore as Draft",
            icon: RotateCcw,
            divider: true,
            onSelect: () => onRestore(program),
          },
        ]),
    ...((program.coursesCount ?? program.courses.length) === 0
      ? [
          {
            label: "Delete permanently",
            icon: Trash2,
            tone: "danger" as const,
            onSelect: () => onDelete(program),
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
            title="Close inspector panel"
            aria-label="Close inspector panel"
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
              <span>Edit program</span>
            </button>
          )}
          <ActionMenu
            label={`Actions for ${program.name}`}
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
              Courses
            </div>
          </div>
          <div className="px-3">
            <div className="text-[15px] font-black text-brand-950 tabular-nums">
              {program.classesCount}
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              Classes
            </div>
          </div>
          <div className="pl-3">
            <div className="text-[15px] font-black text-brand-950 tabular-nums">
              {program.activeEnrollmentsCount}{" "}
              <span className="text-[11px] font-normal text-slate-400">
                / {program.totalCapacity}
              </span>
            </div>
            <div className="text-[11px] font-medium text-slate-500 mt-0.5">
              Enrolled / class capacity
            </div>
          </div>
        </div>

        {/* Setup readiness status line */}
        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
          {!setupRelevant ? (
            <span className="text-slate-500">Delivery closed</span>
          ) : program.classesCount === 0 ? (
            <span className="text-slate-400 italic text-[11.5px]">
              {program.status === "Draft"
                ? "Planning classes"
                : "No classes created yet"}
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
                  {preparing && "Preparation: "}
                  {program.classesMissingMentorCount > 0 &&
                  program.classesMissingScheduleCount > 0
                    ? `${program.classesMissingMentorCount} mentor gaps · ${program.classesMissingScheduleCount} schedule gaps`
                    : program.classesMissingMentorCount > 0
                      ? `${program.classesMissingMentorCount} ${program.classesMissingMentorCount === 1 ? "class needs mentor review" : "classes need mentor review"}`
                      : `${program.classesMissingScheduleCount} ${program.classesMissingScheduleCount === 1 ? "class needs schedule" : "classes need schedule"}`}
                </span>
              </span>
              <div className="flex shrink-0 flex-col items-end gap-1 text-[11.5px] font-bold text-brand-700">
                {preparing ? (
                  <AcademicEntityLink
                    to={`${coordinatorRoutes.classes}?programId=${program.id}`}
                    className="whitespace-nowrap hover:underline"
                  >
                    Review preparation →
                  </AcademicEntityLink>
                ) : (
                  <>
                    {program.classesMissingMentorCount > 0 && (
                      <AcademicEntityLink
                        to={`${coordinatorRoutes.classes}?programId=${program.id}&setupIssue=Mentor`}
                        className="whitespace-nowrap hover:underline"
                      >
                        Review mentors →
                      </AcademicEntityLink>
                    )}
                    {program.classesMissingScheduleCount > 0 && (
                      <AcademicEntityLink
                        to={`${coordinatorRoutes.classes}?programId=${program.id}&setupIssue=Schedule`}
                        className="whitespace-nowrap hover:underline"
                      >
                        Review schedules →
                      </AcademicEntityLink>
                    )}
                  </>
                )}
              </div>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 text-[11.5px]">
              <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
              <span>No mentor/schedule gaps</span>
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
              <span>Add first course to program</span>
            </button>
          )
        ) : program.classesCount > 0 ? (
          <div className="flex flex-col gap-2 pt-1">
            <AcademicEntityLink
              to={`${coordinatorRoutes.classes}?programId=${program.id}`}
              className="group flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-brand-950 shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <span>
                View all {program.classesCount}{" "}
                {program.classesCount === 1 ? "class" : "classes"}
              </span>
              <ArrowRight
                size={14}
                className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-950"
                aria-hidden="true"
              />
            </AcademicEntityLink>

            <AcademicEntityLink
              to={`${coordinatorRoutes.sessions}?programId=${program.id}&programName=${encodeURIComponent(program.name)}&returnTo=${encodeURIComponent(location.pathname + location.search + location.hash)}`}
              className="group flex h-9 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-bold text-brand-950 shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <span>Open timetable schedule</span>
              <ArrowRight
                size={14}
                className="text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:text-brand-950"
                aria-hidden="true"
              />
            </AcademicEntityLink>
          </div>
        ) : setupRelevant ? (
          <p className="text-xs text-slate-600">
            Open a course below to create the first class.
          </p>
        ) : null}
      </div>

      {/* ── 3. Courses in Program (Divided Rows - NO Box-in-Box) ───────────── */}
      <div id="courses" className="flex scroll-mt-24 flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
            Courses in Program
          </span>
          {(program.coursesCount ?? program.courses.length) > 0 &&
            program.status !== "Archived" &&
            program.status !== "Completed" && (
              <button
                type="button"
                onClick={() => onAddCourse(program)}
                className="inline-flex items-center gap-1 text-[11.5px] font-bold text-brand-700 hover:text-brand-900 hover:underline"
              >
                <Plus size={12} />
                <span>Add course</span>
              </button>
            )}
        </div>

        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {(program.coursesCount ?? program.courses.length) === 0 ? (
            <div className="py-4 text-center text-xs text-slate-400">
              No courses created in this program yet.
            </div>
          ) : (
            visibleCourses.map((course) => {
              const courseGaps =
                course.classesMissingMentorCount +
                course.classesMissingScheduleCount;

              return (
                <AcademicEntityLink
                  key={course.id}
                  to={coordinatorRoutes.course(course.id)}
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
                      <span>{course.level}</span>
                      <span className="text-slate-300">·</span>
                      <span>
                        {course.classesCount}{" "}
                        {course.classesCount === 1 ? "class" : "classes"}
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
                                ? `${course.classesMissingMentorCount} mentor gaps · ${course.classesMissingScheduleCount} schedule gaps`
                                : course.classesMissingMentorCount > 0
                                  ? `${course.classesMissingMentorCount} ${course.classesMissingMentorCount === 1 ? "class needs mentor review" : "classes need mentor review"}`
                                  : `${course.classesMissingScheduleCount} ${course.classesMissingScheduleCount === 1 ? "class needs schedule" : "classes need schedule"}`}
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
          to={`${coordinatorRoutes.courses}?programId=${program.id}`}
          className="text-xs font-semibold text-brand-700 hover:underline"
        >
          Showing {visibleCourses.length} of{" "}
          {program.coursesCount ?? program.courses.length} courses · View all
          courses →
        </AcademicEntityLink>
      )}

      <div className="border-t border-slate-100 pt-3 text-xs">
        <h4 className="font-semibold text-slate-500 mb-2.5">
          Program information
        </h4>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-slate-600">
          <dt className="text-slate-400 font-medium">Coordinator</dt>
          <dd className="break-words font-semibold text-slate-700">
            {program.coordinatorName || "Not assigned"}
          </dd>
          <dt className="text-slate-400 font-medium">School reference</dt>
          <dd className="break-words text-slate-700">
            {program.hopeSchoolLink || "Not set"}
          </dd>
        </dl>
      </div>
    </aside>
  );
}
