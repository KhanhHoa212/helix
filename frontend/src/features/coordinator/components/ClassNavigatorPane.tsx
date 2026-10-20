import { useEffect } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Plus, Search } from "lucide-react";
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

const STATUS_LABEL: Record<string, string> = {
  Upcoming: "Upcoming",
  InProgress: "In progress",
  Completed: "Completed",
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
  return (
    <button
      type="button"
      onClick={() => onSelect(item.id)}
      aria-pressed={isSelected}
      className={cn(
        "relative w-full rounded-lg border-l-2 px-3 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600",
        isSelected
          ? "border-brand-600 bg-brand-50"
          : "border-transparent hover:bg-surface-muted",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span
          title={item.name}
          className={cn(
            "min-w-0 break-words text-[13px] font-semibold leading-snug",
            isSelected ? "text-brand-700" : "text-brand-950",
          )}
        >
          {item.name}
        </span>
        <span className="flex shrink-0 items-center gap-1 text-[10px] text-ink-muted">
          <span
            className={cn("h-1.5 w-1.5 rounded-full", STATUS_DOT[item.status])}
          />
          {STATUS_LABEL[item.status] || item.status}
        </span>
      </div>
      <p
        title={item.courseName}
        className="mt-1 truncate text-[11px] text-ink-muted"
      >
        {item.courseName}
      </p>
      <p
        title={item.programName}
        className="truncate text-[10px] text-ink-subtle"
      >
        {item.programName}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span
          title={item.mentorName || "No class mentor"}
          className="min-w-0 truncate"
        >
          {item.mentorName || "No class mentor"}
        </span>
        <span className="shrink-0 font-medium text-ink">
          {item.activeEnrollmentsCount}/{item.capacity}{" "}
          <span className="font-normal text-ink-muted">seats</span>
        </span>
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
      { replace: true, preventScrollReset: true, state: location.state },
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
                  {
                    replace: true,
                    preventScrollReset: true,
                    state: location.state,
                  },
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
            className="h-8 w-full rounded-lg border border-line bg-white pl-8 pr-3 text-[12px] placeholder:text-ink-muted focus:border-brand-700 focus:outline-none focus:ring-1 focus:ring-brand-700 transition-all"
          />
        </div>
        <div className="flex gap-2">
          <select
            value={courseFilter}
            onChange={(e) => updateFilter("courseId", e.target.value)}
            aria-label="Filter classes by course"
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-white px-2 text-[11px] text-ink focus:border-brand-700 focus:outline-none"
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
            className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-white px-2 text-[11px] text-ink focus:border-brand-700 focus:outline-none"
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
        {!loading &&
          !error &&
          selectedClassId &&
          data &&
          !classes.some((item) => item.id === selectedClassId) && (
            <p
              role="status"
              className="mb-2 rounded-lg bg-surface-muted px-3 py-2 text-[11px] text-ink-muted"
            >
              The selected class is outside this page or filter. Its workspace
              remains open.
            </p>
          )}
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
