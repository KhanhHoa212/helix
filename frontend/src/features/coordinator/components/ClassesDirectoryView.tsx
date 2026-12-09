import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Clock,
  GraduationCap,
  Layers3,
  PlayCircle,
  Plus,
  Search,
  Settings2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Button, EmptyState, StatusBadge } from "@/components/ui";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { AcademicHierarchyStrip } from "@/features/coordinator/components/AcademicHierarchyStrip";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { useWorkspacePagination } from "@/features/coordinator/hooks/useWorkspacePagination";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import type { ClassRecord, ClassStatus } from "@/features/coordinator/types";
import { parseSetupFilter } from "@/features/coordinator/types/dashboard";
import { resolveClassDisplayStatus } from "@/features/coordinator/utils/classDisplayStatus";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import { formatDate } from "@/shared/utils/date";

interface ClassesDirectoryViewProps {
  onOpenClass: (cls: ClassRecord) => void;
  onOpenSettings: (cls: ClassRecord) => void;
  onCreateNew: () => void;
}

const SETUP_ISSUE_KEYS = {
  Mentor: "academic:classNav.mentorShort",
  Period: "academic:classNav.periodShort",
  Schedule: "academic:classNav.scheduleShort",
} as const;

export default function ClassesDirectoryView({
  onOpenClass,
  onOpenSettings,
  onCreateNew,
}: ClassesDirectoryViewProps) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const { pageNumber, pageSize, setPageNumber } = useWorkspacePagination();

  const search = params.get("search") || "";
  const requestedStatus = params.get("status") || "";
  const statusFilter: ClassStatus | "" = (
    ["Upcoming", "InProgress", "Completed", "Archived"] as string[]
  ).includes(requestedStatus)
    ? (requestedStatus as ClassStatus)
    : "";
  const courseFilter = params.get("courseId") || "";
  const programId = Number(params.get("programId")) || undefined;
  const setupIssue = parseSetupFilter(params.get("setupIssue"));

  const updateFilter = (key: string, value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        next.delete("page");
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const clearAllFilters = () => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete("search");
        next.delete("status");
        next.delete("courseId");
        next.delete("programId");
        next.delete("setupIssue");
        next.delete("page");
        return next;
      },
      { replace: true, state: location.state },
    );
  };

  const selectedProgramQuery = useApiResource(
    (signal) => programsApi.get(programId!, { signal }),
    [programId],
    {
      queryKey: coordinatorQueryKeys.programs.detail(programId ?? 0),
      enabled: Number.isSafeInteger(programId) && (programId ?? 0) > 0,
    },
  );

  const coursesQuery = useApiResource(
    (signal) =>
      coursesApi.list(
        {
          pageNumber: 1,
          pageSize: 100,
          programId,
        },
        { signal },
      ),
    [programId],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "class-directory-filter",
        programId ?? "all",
      ]),
    },
  );

  const { data, loading, refreshing, error, reload } = useApiResource(
    (signal) =>
      classesApi.list(
        {
          search: search || undefined,
          status: statusFilter || undefined,
          courseId: courseFilter ? Number(courseFilter) : undefined,
          programId,
          setupIssue: setupIssue || undefined,
          pageNumber,
          pageSize,
        },
        { signal },
      ),
    [
      search,
      statusFilter,
      courseFilter,
      programId,
      setupIssue,
      pageNumber,
      pageSize,
    ],
    {
      queryKey: coordinatorQueryKeys.classes.list([
        search,
        statusFilter,
        courseFilter,
        programId ?? "",
        setupIssue ?? "",
        pageNumber,
        pageSize,
      ]),
    },
  );

  const classes = pageItems(data);
  const totalCount = data?.totalCount ?? classes.length;
  const totalPages = pageCount(data);
  const hasFilters = Boolean(
    search || statusFilter || courseFilter || programId || setupIssue,
  );

  const statusTabs: ReadonlyArray<SectionPillItem<string>> = [
    {
      key: "",
      label: t("academic:classNav.allStatuses"),
      icon: Layers3,
      tone: "brand",
      count: !loading && !error && statusFilter === "" ? totalCount : null,
    },
    {
      key: "InProgress",
      label: t("academic:classNav.inProgress"),
      icon: PlayCircle,
      tone: "sky",
      count:
        !loading && !error && statusFilter === "InProgress" ? totalCount : null,
    },
    {
      key: "Upcoming",
      label: t("academic:status.Upcoming"),
      icon: Clock,
      tone: "amber",
      count:
        !loading && !error && statusFilter === "Upcoming" ? totalCount : null,
    },
    {
      key: "Completed",
      label: t("academic:status.Completed"),
      icon: CheckCircle2,
      tone: "emerald",
      count:
        !loading && !error && statusFilter === "Completed" ? totalCount : null,
    },
    {
      key: "Archived",
      label: t("academic:status.Archived"),
      icon: Archive,
      tone: "slate",
      count:
        !loading && !error && statusFilter === "Archived" ? totalCount : null,
    },
  ];

  const courseOptions = [
    { value: "", label: t("academic:courses.all") },
    ...pageItems(coursesQuery.data).map((course) => ({
      value: String(course.id),
      label: course.name,
    })),
  ];

  const selectedCourseObj = courseFilter
    ? pageItems(coursesQuery.data).find((c) => String(c.id) === courseFilter)
    : undefined;

  const scopedProgram = programId
    ? {
        id: programId,
        name:
          selectedProgramQuery.data?.name ||
          classes[0]?.programName ||
          t("academic:fields.programNumber", { id: programId }),
      }
    : selectedCourseObj?.programId
      ? {
          id: selectedCourseObj.programId,
          name:
            selectedCourseObj.programName ||
            classes[0]?.programName ||
            t("academic:fields.programNumber", {
              id: selectedCourseObj.programId,
            }),
        }
      : null;

  const scopedCourse = courseFilter
    ? {
        id: Number(courseFilter),
        name:
          selectedCourseObj?.name ||
          classes[0]?.courseName ||
          t("academic:fields.courseNumber", { id: Number(courseFilter) }),
      }
    : null;

  // Group classes by Course (ordered by Program -> Course so sibling courses stay adjacent).
  const groupedByCourse: Array<{
    courseId: number;
    courseName: string;
    programId: number;
    programName: string;
    classes: ClassRecord[];
  }> = [];
  const courseGroupIndex = new Map<number, number>();
  for (const cls of classes) {
    const idx = courseGroupIndex.get(cls.courseId);
    if (idx !== undefined) {
      groupedByCourse[idx].classes.push(cls);
    } else {
      courseGroupIndex.set(cls.courseId, groupedByCourse.length);
      groupedByCourse.push({
        courseId: cls.courseId,
        courseName: cls.courseName,
        programId: cls.programId,
        programName: cls.programName,
        classes: [cls],
      });
    }
  }
  groupedByCourse.sort((a, b) => {
    const pCmp = (a.programName || "").localeCompare(b.programName || "");
    if (pCmp !== 0) return pCmp;
    return (a.courseName || "").localeCompare(b.courseName || "");
  });

  return (
    <div className="space-y-4">
      {/* 1 · Clean Unified Header (1:1 Student MyCoursesPage rhythm — zero verbose fluff) */}
      <WorkspacePageHeader
        headingId="coordinator-classes-heading"
        busy={loading || refreshing}
        title={t("academic:classWorkspace.title")}
        count={!loading && !error ? totalCount.toLocaleString() : null}
        actions={
          <Button
            icon={Plus}
            onClick={onCreateNew}
            className="h-10 shrink-0 rounded-xl px-4"
          >
            {t("academic:classes.create")}
          </Button>
        }
      />

      {/* 1b · Clear 3-tier containment strip: Program ⊃ Course ⊃ Class */}
      <AcademicHierarchyStrip
        activeTier="classes"
        scopedProgram={scopedProgram}
        scopedCourse={scopedCourse}
      />

      {/* 2 · Vibrant Squircle Section Bar + Search & Course Scope */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <SectionPillTabs
          ariaLabel={t("academic:classNav.allStatuses")}
          items={statusTabs}
          active={statusFilter}
          disabled={loading}
          onChange={(next) => updateFilter("status", next)}
        />

        <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">
          <label className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-none">
            <Search
              size={16}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => updateFilter("search", e.target.value)}
              placeholder={t("studentAssignments:workspaceSearchClasses")}
              aria-label={t("studentAssignments:workspaceSearchClasses")}
              className="h-10 w-full min-w-0 rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20"
            />
          </label>

          <CoordinatorSelectDropdown<string>
            ariaLabel={t("academic:courses.title")}
            value={courseFilter}
            onChange={(val) => updateFilter("courseId", val)}
            options={courseOptions}
            size="md"
            buttonClassName="!h-10 rounded-xl text-sm"
            className="w-full shrink-0 sm:w-52"
          />
        </div>
      </div>

      {/* Active deep-link scope chips (Program / Setup issue) */}
      {(programId || setupIssue) && (
        <div className="flex flex-wrap items-center gap-2">
          {programId && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
              <span>{selectedProgramQuery.data?.name || `#${programId}`}</span>
              <button
                type="button"
                onClick={() => updateFilter("programId", "")}
                aria-label={t("academic:actions.clearFilters")}
                className="rounded-full p-0.5 hover:bg-brand-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          )}
          {setupIssue && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {setupIssue === "All"
                  ? t("overview:needsAttention")
                  : t(SETUP_ISSUE_KEYS[setupIssue])}
              </span>
              <button
                type="button"
                onClick={() => updateFilter("setupIssue", "")}
                aria-label={t("academic:actions.clearFilters")}
                className="rounded-full p-0.5 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          )}
        </div>
      )}

      {/* 3 · Main Surface: 3-Column Class Card Grid (1:1 Student MyCoursesPage) */}
      {loading ? (
        <SkeletonState rows={6} />
      ) : error ? (
        <div className="rounded-2xl border border-line bg-surface p-6">
          <ErrorState error={error} onRetry={reload} />
        </div>
      ) : !classes.length ? (
        <section className="rounded-2xl border border-line bg-surface p-8">
          <EmptyState
            title={t("studentAssignments:workspaceNoClasses")}
            description={
              hasFilters
                ? t("academic:programs.filteredHelp")
                : t("academic:classWorkspace.selectHelp")
            }
            action={
              hasFilters ? (
                <Button variant="secondary" onClick={clearAllFilters}>
                  {t("academic:actions.clearFilters")}
                </Button>
              ) : (
                <Button icon={Plus} onClick={onCreateNew}>
                  {t("academic:classes.create")}
                </Button>
              )
            }
          />
        </section>
      ) : (
        <>
          <div className="flex min-w-0 flex-col gap-5">
            {groupedByCourse.map((group) => (
              <section
                key={group.courseId}
                className="rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5"
              >
                {/* Parent Course Band Header (Program › Course) */}
                <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-teal-500/12 text-teal-700">
                      <BookOpen size={16} aria-hidden="true" />
                    </span>
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
                      {group.programName ? (
                        <>
                          <Link
                            to={routes.program(group.programId)}
                            className="truncate text-xs font-medium text-ink-muted no-underline hover:text-brand-700 hover:underline"
                          >
                            {group.programName}
                          </Link>
                          <ChevronRight
                            size={13}
                            className="shrink-0 text-ink-subtle"
                            aria-hidden="true"
                          />
                        </>
                      ) : null}
                      <Link
                        to={`${routes.course(group.courseId)}?programId=${group.programId}`}
                        className="truncate font-bold text-ink no-underline hover:text-brand-700 hover:underline"
                      >
                        {group.courseName}
                      </Link>
                      <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">
                        {t("academic:fields.classCount", {
                          count: group.classes.length,
                        })}
                      </span>
                    </div>
                  </div>

                  <Link
                    to={`${routes.course(group.courseId)}?programId=${group.programId}`}
                    className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700 no-underline hover:underline"
                  >
                    {t("academic:courses.overview")}
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </div>

                {/* 3-Column Student-Parity Class Cards inside this Course Section */}
                <div className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                  {group.classes.map((cls) => {
                    const displayStatus = resolveClassDisplayStatus(cls);
                    const isCompleted = displayStatus === "Completed";
                    const isArchived = displayStatus === "Archived";
                    const totalSessions = cls.sessionsCount ?? 0;
                    const completedSessions = Math.max(
                      0,
                      totalSessions - (cls.upcomingSessionsCount ?? 0),
                    );
                    const progressPct = totalSessions
                      ? Math.min(
                          100,
                          Math.round((completedSessions / totalSessions) * 100),
                        )
                      : 0;
                    const setupIssues = cls.setupIssues ?? [];

                    return (
                      <article
                        key={cls.id}
                        className="group relative flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-300"
                      >
                        {/* Header: Squircle Emblem + Big Bold Class Title + Truthful Status */}
                        <div className="flex items-start gap-3">
                          <span
                            className={cn(
                              "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-xs",
                              isCompleted
                                ? "bg-emerald-600"
                                : isArchived
                                  ? "bg-slate-500"
                                  : setupIssues.length > 0
                                    ? "bg-amber-500"
                                    : "bg-brand-600",
                            )}
                            aria-hidden="true"
                          >
                            {isCompleted ? (
                              <CheckCircle2 className="h-5 w-5" />
                            ) : isArchived ? (
                              <Archive className="h-5 w-5" />
                            ) : (
                              <GraduationCap className="h-5 w-5" />
                            )}
                          </span>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => onOpenClass(cls)}
                                className="min-w-0 cursor-pointer truncate text-left text-base font-bold text-ink transition-colors group-hover:text-brand-700"
                                title={cls.name}
                              >
                                {cls.name}
                              </button>
                              <span className="shrink-0">
                                <StatusBadge status={displayStatus} />
                              </span>
                            </div>
                            <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
                              <UserCheck
                                size={13}
                                className="shrink-0 text-ink-subtle"
                                aria-hidden="true"
                              />
                              <span
                                className={cn(
                                  "truncate font-medium",
                                  !cls.mentorName && "text-amber-700",
                                )}
                              >
                                {cls.mentorName ||
                                  t("academic:classNav.noMentor")}
                              </span>
                            </p>
                          </div>
                        </div>

                        {/* Enrolled Count & Setup Warning */}
                        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                          <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-ink">
                            <Users
                              size={13}
                              className="text-ink-subtle"
                              aria-hidden="true"
                            />
                            {cls.activeEnrollmentsCount}/{cls.capacity}
                          </span>
                          {setupIssues.length > 0 && (
                            <span
                              className="inline-flex max-w-full items-center gap-1 rounded-full bg-amber-500/12 px-2 py-0.5 text-xs font-semibold text-amber-800"
                              title={setupIssues
                                .map((i) => t(SETUP_ISSUE_KEYS[i]))
                                .join(", ")}
                            >
                              <AlertTriangle
                                size={12}
                                className="shrink-0"
                                aria-hidden="true"
                              />
                              <span className="truncate">
                                {t("academic:readiness.setupGaps", {
                                  count: setupIssues.length,
                                })}
                              </span>
                            </span>
                          )}
                        </div>

                        {/* Progress Bar (exact Student style) */}
                        <div className="mt-3.5 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-ink-muted">
                              {t("studentAssignments:workspaceProgress")}
                            </span>
                            <span className="font-semibold tabular-nums text-ink">
                              {completedSessions}/{totalSessions}
                              <span className="ml-1 font-normal text-ink-subtle">
                                ({progressPct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                isCompleted
                                  ? "bg-emerald-600"
                                  : isArchived
                                    ? "bg-slate-400"
                                    : "bg-brand-600",
                              )}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>

                        {/* Single Concise Next Session / Period Line */}
                        <div className="mt-3.5 flex items-center gap-2 text-xs text-ink-muted">
                          <Clock
                            size={14}
                            className={cn(
                              "shrink-0",
                              cls.nextSessionDate
                                ? "text-brand-600"
                                : "text-ink-subtle",
                            )}
                            aria-hidden="true"
                          />
                          {cls.nextSessionDate ? (
                            <span className="truncate tabular-nums">
                              <span className="font-medium text-ink">
                                {t("studentAssignments:workspaceNext")}:
                              </span>{" "}
                              {formatDate(cls.nextSessionDate, "DD/MM/YYYY")}
                              {cls.nextSessionStartTime
                                ? ` · ${cls.nextSessionStartTime.slice(0, 5)}`
                                : ""}
                            </span>
                          ) : (
                            <span className="truncate text-ink-subtle">
                              {t("studentAssignments:workspaceNoNext")}
                            </span>
                          )}
                        </div>

                        {/* Clean Uniform Footer Actions */}
                        <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-4">
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={Settings2}
                            className="h-9"
                            onClick={() => onOpenSettings(cls)}
                          >
                            {t("academic:classWorkspace.settings")}
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            icon={ArrowRight}
                            className="h-9 min-w-[116px] justify-center"
                            onClick={() => onOpenClass(cls)}
                          >
                            {t("studentAssignments:workspaceOpenClass")}
                          </Button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="rounded-2xl border border-line bg-surface px-5 py-3">
              <Pagination
                page={pageNumber}
                totalPages={totalPages}
                totalCount={totalCount}
                pageSize={pageSize}
                disabled={loading || refreshing}
                onChange={setPageNumber}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}
