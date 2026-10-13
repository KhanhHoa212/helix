import { useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { AlertTriangle, BookOpen, Plus, Search, Users } from "lucide-react";
import { EmptyState, Button } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { useWorkspacePagination } from "@/features/coordinator/hooks/useWorkspacePagination";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import type { ClassRecord, ClassStatus } from "@/features/coordinator/types";
import { parseSetupFilter } from "@/features/coordinator/types/dashboard";

const STATUS_DOT: Record<string, string> = {
  Upcoming: "bg-blue-400",
  InProgress: "bg-emerald-400",
  Completed: "bg-slate-300",
  Archived: "bg-slate-300",
};

const STATUS_PILL: Record<string, string> = {
  Upcoming: "bg-blue-50 text-blue-700",
  InProgress: "bg-emerald-50 text-emerald-700",
  Completed: "bg-slate-100 text-slate-500",
  Archived: "bg-slate-100 text-slate-400",
};

const STATUS_LABEL: Record<string, string> = {
  Upcoming: "Upcoming",
  InProgress: "In progress",
  Completed: "Done",
  Archived: "Archived",
};

function ClassNavItem({
  item,
  isSelected,
  onSelect,
}: {
  item: ClassRecord;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) {
  const hasMentor = Boolean(item.mentorId);
  const hasSchedule = Boolean(
    item.schedulePattern || item.scheduleSlots?.length,
  );
  const operational =
    item.status === "Upcoming" || item.status === "InProgress";
  const showWarning = operational && (!hasMentor || !hasSchedule);

  const enrollPct =
    item.capacity > 0
      ? Math.round((item.activeEnrollmentsCount / item.capacity) * 100)
      : 0;

  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-pressed={isSelected}
      className={cn(
        "relative w-full rounded-xl px-3 py-3 text-left transition-colors",
        isSelected
          ? "bg-brand-50 ring-1 ring-brand-200"
          : "hover:bg-surface-muted",
      )}
    >
      {/* Selected indicator bar */}
      {isSelected && (
        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-brand-500" />
      )}

      <div className="flex items-start gap-3">
        {/* Status dot + avatar */}
        <div className="relative mt-0.5 shrink-0">
          <div
            className={cn(
              "flex h-9 w-9 items-center justify-center rounded-lg text-brand-600 transition-colors",
              isSelected ? "bg-brand-100" : "bg-surface-muted",
            )}
          >
            <Users size={17} strokeWidth={1.5} />
          </div>
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-white",
              STATUS_DOT[item.status] || "bg-slate-300",
            )}
          />
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          {/* Row 1: name + status pill */}
          <div className="flex items-center justify-between gap-2">
            <span
              title={item.name}
              className={cn(
                "truncate text-[13px] font-bold leading-tight",
                isSelected ? "text-brand-700" : "text-brand-950",
              )}
            >
              {item.name}
            </span>
            <span
              className={cn(
                "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold",
                STATUS_PILL[item.status],
              )}
            >
              {STATUS_LABEL[item.status] || item.status}
            </span>
          </div>

          {/* Row 2: course */}
          <div className="mt-0.5 flex items-center gap-1 text-[11px] text-ink-muted">
            <BookOpen size={10} className="shrink-0" />
            <span title={item.courseName} className="truncate">
              {item.courseName}
            </span>
          </div>

          {/* Row 3: mentor + enrollment */}
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span
              title={item.mentorName || "No mentor"}
              className={cn(
                "truncate text-[11px]",
                hasMentor ? "text-ink-subtle" : "italic text-ink-muted/70",
              )}
            >
              {item.mentorName || "No mentor"}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              {showWarning && (
                <AlertTriangle
                  size={11}
                  className="text-amber-500"
                  aria-label="Setup incomplete"
                />
              )}
              <span className="text-[11px] font-semibold text-ink-dark">
                {item.activeEnrollmentsCount}/{item.capacity}
              </span>
            </div>
          </div>

          {/* Row 4: enrollment bar (only if has enrollments or selected) */}
          {(item.activeEnrollmentsCount > 0 || isSelected) && (
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-line">
              <div
                className={cn(
                  "h-full rounded-full transition-all",
                  enrollPct >= 90
                    ? "bg-red-400"
                    : enrollPct >= 60
                      ? "bg-amber-400"
                      : "bg-brand-400",
                )}
                style={{ width: `${enrollPct}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

interface ClassNavigatorPaneProps {
  selectedClassId: number | null;
  onSelect: (id: number) => void;
  onCreateNew: () => void;
}

export default function ClassNavigatorPane({
  selectedClassId,
  onSelect,
  onCreateNew,
}: ClassNavigatorPaneProps) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const { pageNumber, pageSize, setPageNumber } = useWorkspacePagination();
  const search = params.get("search") || "";
  const requestedStatus = params.get("status") || "";
  const statusFilter = (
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

  const { data, loading, error, reload } = useApiResource(
    (signal) =>
      classesApi.list(
        {
          search: search || undefined,
          status: statusFilter || undefined,
          courseId: courseFilter ? Number(courseFilter) : undefined,
          programId,
          setupIssue,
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
        "navigator",
        search,
        statusFilter,
        courseFilter,
        programId,
        setupIssue,
        pageNumber,
        pageSize,
      ]),
    },
  );

  const coursesQuery = useApiResource(
    (signal) =>
      coursesApi.list({ programId, pageNumber: 1, pageSize: 100 }, { signal }),
    [programId],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "navigator-filter",
        programId,
      ]),
    },
  );

  useEffect(() => {
    if (
      data &&
      !loading &&
      !error &&
      pageNumber > Math.max(1, data.totalPages)
    ) {
      setPageNumber(Math.max(1, data.totalPages));
    }
  }, [data, loading, error, pageNumber, setPageNumber]);

  const classes = data ? pageItems(data) : [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="flex h-full flex-col border-r border-line bg-white">
      {/* ── Header ── */}
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5">
        <div>
          <h2 className="text-[15px] font-bold text-brand-950">Classes</h2>
          <p className="text-[11px] text-ink-muted">
            {totalCount} class{totalCount !== 1 ? "es" : ""}
          </p>
        </div>
        <Button
          onClick={onCreateNew}
          size="sm"
          icon={Plus}
          className="shadow-sm"
        >
          New class
        </Button>
      </div>

      {/* ── Filters ── */}
      <div className="space-y-2 border-b border-line px-3 py-2.5">
        {setupIssue && (
          <div className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs">
            <div className="flex items-center justify-between gap-2 text-amber-900">
              <span className="font-semibold">
                {setupIssue === "All"
                  ? "Setup attention"
                  : `Missing ${setupIssue.toLowerCase()}`}
              </span>
              <button
                type="button"
                onClick={() => updateFilter("setupIssue", "")}
                className="text-brand-700 hover:underline focus-visible:outline-brand-600"
              >
                Clear
              </button>
            </div>
            <p className="mt-1 text-[11px] text-amber-800">
              Upcoming and in-progress classes in active programs.
            </p>
          </div>
        )}
        {programId && (
          <div className="flex items-center justify-between gap-2 text-xs text-brand-700">
            <span className="truncate" title={classes[0]?.programName}>
              Program: {classes[0]?.programName || `#${programId}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setParams(
                  (current) => {
                    const next = new URLSearchParams(current);
                    next.delete("programId");
                    next.delete("courseId");
                    next.delete("page");
                    return next;
                  },
                  { replace: true, state: location.state },
                );
              }}
              className="shrink-0 hover:underline"
            >
              Clear scope
            </button>
          </div>
        )}
        <div className="relative">
          <Search
            size={13}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => updateFilter("search", e.target.value)}
            aria-label="Search classes"
            placeholder="Search classes..."
            className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-[12px] placeholder:text-ink-muted/50 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500 transition-all"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={courseFilter}
            onChange={(e) => updateFilter("courseId", e.target.value)}
            aria-label="Filter classes by course"
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-white px-2 text-[11px] text-ink-dark focus:border-brand-500 focus:outline-none"
          >
            <option value="">All courses</option>
            {courseFilter &&
              !pageItems(coursesQuery.data).some(
                (course) => String(course.id) === courseFilter,
              ) && <option value={courseFilter}>Course #{courseFilter}</option>}
            {pageItems(coursesQuery.data).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => updateFilter("status", e.target.value)}
            aria-label="Filter classes by status"
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-white px-2 text-[11px] text-ink-dark focus:border-brand-500 focus:outline-none"
          >
            <option value="">All status</option>
            <option value="Upcoming">Upcoming</option>
            <option value="InProgress">In progress</option>
            <option value="Completed">Completed</option>
            <option value="Archived">Archived</option>
          </select>
        </div>
        {coursesQuery.error && (
          <ErrorState
            error={coursesQuery.error}
            onRetry={coursesQuery.reload}
          />
        )}
        {(coursesQuery.data?.totalCount || 0) > 100 && (
          <p className="text-[11px] text-ink-muted">
            First 100 courses shown. Search classes by course name to find
            others.
          </p>
        )}
      </div>

      {/* ── Class list ── */}
      <div className="flex-1 overflow-y-auto p-2">
        {loading ? (
          <div className="space-y-2 p-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-[80px] animate-pulse rounded-xl bg-surface-muted"
              />
            ))}
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : classes.length === 0 ? (
          <div className="py-10 text-center">
            <EmptyState title="No classes found" />
          </div>
        ) : (
          <ul className="m-0 flex flex-col gap-0.5 p-0">
            {classes.map((item) => (
              <li key={item.id}>
                <ClassNavItem
                  item={item}
                  isSelected={item.id === selectedClassId}
                  onSelect={onSelect}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
      {data && (
        <Pagination
          page={pageNumber}
          pageSize={pageSize}
          totalPages={data.totalPages}
          totalCount={data.totalCount}
          onChange={setPageNumber}
          disabled={loading || Boolean(error)}
          hideOnSinglePage
        />
      )}
    </div>
  );
}
