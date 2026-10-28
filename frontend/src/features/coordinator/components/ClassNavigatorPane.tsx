import { useEffect, useId, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { AlertTriangle, Plus, Search } from "lucide-react";
import { EmptyState, Button } from "@/components/ui";
import { ErrorState } from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import { useWorkspacePagination } from "@/features/coordinator/hooks/useWorkspacePagination";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { pageItems, useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import type { ClassRecord, ClassStatus } from "@/features/coordinator/types";
import { parseSetupFilter } from "@/features/coordinator/types/dashboard";
import {
  classNavigatorNoticeMessages,
  getClassNavigatorNotice,
} from "@/features/coordinator/utils/classNavigatorNotice";

import {
  CoordinatorSelectDropdown,
  type DropdownOption,
} from "@/features/coordinator/components/CoordinatorSelectDropdown";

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

const STATUS_OPTIONS: DropdownOption<string>[] = [
  { value: "", label: "All status" },
  { value: "Upcoming", label: "Upcoming" },
  { value: "InProgress", label: "In progress" },
  { value: "Completed", label: "Completed" },
  { value: "Archived", label: "Archived" },
];

const SETUP_ISSUE_LABELS: Record<
  "Mentor" | "Period" | "Schedule",
  { label: string; desc: string }
> = {
  Mentor: {
    label: "Mentor",
    desc: "Mentor unassigned or account unavailable",
  },
  Period: {
    label: "Delivery period",
    desc: "Start or end dates need review",
  },
  Schedule: {
    label: "Schedule",
    desc: "No weekly timetable and no non-cancelled sessions",
  },
};

function ClassSetupWarningBadge({
  issues,
}: {
  issues: Array<"Mentor" | "Period" | "Schedule">;
}) {
  const [open, setOpen] = useState(false);
  const [placeAbove, setPlaceAbove] = useState(false);
  const tooltipId = useId();

  if (!issues || issues.length === 0) return null;

  const fullDescription = issues
    .map((issue) =>
      issue === "Mentor"
        ? "mentor missing or unavailable"
        : issue === "Period"
          ? "delivery dates need review"
          : "no weekly schedule or non-cancelled sessions",
    )
    .join("; ");

  const handleOpen = (el: HTMLElement | null) => {
    if (el) {
      const rect = el.getBoundingClientRect();
      setPlaceAbove(rect.bottom + 140 > window.innerHeight);
    }
    setOpen(true);
  };

  return (
    <div
      className="relative inline-flex items-center"
      onMouseEnter={(e) => handleOpen(e.currentTarget)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleOpen(e.currentTarget);
        }}
        onFocus={(e) => handleOpen(e.currentTarget)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        aria-label={`Setup needs review: ${fullDescription}`}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        className="inline-flex shrink-0 items-center gap-0.5 rounded border border-amber-300/80 bg-amber-50 px-1 py-0.5 text-[10px] font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
      >
        <AlertTriangle
          size={10}
          className="shrink-0 text-amber-600"
          aria-hidden="true"
        />
        <span>{issues.length}</span>
      </button>

      {open && (
        <div
          id={tooltipId}
          role="tooltip"
          className={cn(
            "absolute right-0 z-50 w-60 rounded-xl border border-amber-200 bg-white p-2.5 text-left text-xs shadow-xl ring-1 ring-black/5 animate-in fade-in-0 zoom-in-95 pointer-events-none",
            placeAbove ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          <div className="flex items-center gap-1.5 font-semibold text-amber-900 border-b border-amber-100 pb-1.5 mb-1.5 text-[11px]">
            <AlertTriangle
              size={12}
              className="text-amber-600 shrink-0"
              aria-hidden="true"
            />
            <span>Setup attention needed ({issues.length})</span>
          </div>
          <ul className="space-y-1 text-[11px] text-slate-600">
            {issues.map((key) => {
              const info = SETUP_ISSUE_LABELS[key];
              return (
                <li key={key} className="flex items-start gap-1.5">
                  <span className="font-semibold text-amber-800 shrink-0 mt-0.5">
                    •
                  </span>
                  <span>
                    <strong className="font-semibold text-slate-800">
                      {info?.label || key}:
                    </strong>{" "}
                    {info?.desc || key}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

function ClassNavItem({
  item,
  isSelected,
  onSelect,
}: {
  item: ClassRecord;
  isSelected: boolean;
  onSelect: (id: number) => void;
}) {
  const setupIssues = item.setupIssues ?? [];
  const setupDescriptionId = useId();

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => onSelect(item.id)}
        aria-pressed={isSelected}
        aria-describedby={setupIssues.length ? setupDescriptionId : undefined}
        className={cn(
          "relative w-full rounded-lg border-l-2 px-3 py-2 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 min-h-[64px] h-auto",
          isSelected
            ? "border-brand-600 bg-brand-50"
            : "border-transparent hover:bg-surface-muted",
        )}
      >
        {/* ── Row 1: Class Name & #ID (left) + Seats & Status dot (right) ── */}
        <div className="flex items-start justify-between gap-2">
          <p
            title={`${item.name} #${item.id}`}
            className={cn(
              "min-w-0 flex-1 line-clamp-2 break-words text-[13px] font-semibold leading-snug",
              isSelected ? "text-brand-700" : "text-brand-950",
            )}
          >
            <span>{item.name}</span>
            <span className="ml-1 font-mono text-[10px] font-normal text-slate-400 select-none">
              #{item.id}
            </span>
          </p>
          <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
            <span
              className="font-medium text-ink tabular-nums text-[11px]"
              aria-label={`${item.activeEnrollmentsCount} enrolled of ${item.capacity} capacity`}
              title={`${item.activeEnrollmentsCount}/${item.capacity} students`}
            >
              {item.activeEnrollmentsCount}/{item.capacity}
            </span>
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full shrink-0",
                STATUS_DOT[item.status],
              )}
              title={STATUS_LABEL[item.status] || item.status}
              aria-label={STATUS_LABEL[item.status] || item.status}
            />
          </div>
        </div>

        {/* ── Row 2: Full Course Name (Primary context) ── */}
        <p
          title={item.courseName}
          className="mt-0.5 truncate text-[11px] font-medium text-slate-700 leading-tight"
        >
          {item.courseName}
        </p>

        {/* ── Row 3: Program & Mentor (left) + Warning Badge (right) ── */}
        <div
          className={cn(
            "mt-1 flex items-center justify-between gap-1.5 text-[10px] text-ink-muted leading-tight",
            setupIssues.length > 0 && "pr-9",
          )}
        >
          <div className="flex min-w-0 items-center gap-1 truncate text-slate-500">
            <span className="truncate max-w-[125px]" title={item.programName}>
              {item.programName}
            </span>
            <span className="text-slate-300 shrink-0 select-none">·</span>
            <span
              title={item.mentorName || "No class mentor assigned"}
              className={cn(
                "truncate",
                !item.mentorName
                  ? "italic font-medium text-amber-800"
                  : "text-slate-600",
              )}
            >
              {item.mentorName || "No class mentor"}
            </span>
          </div>
        </div>
      </button>
      {setupIssues.length > 0 && (
        <>
          <span id={setupDescriptionId} className="sr-only">
            Setup needs review:{" "}
            {setupIssues
              .map((issue) => SETUP_ISSUE_LABELS[issue].desc)
              .join("; ")}
          </span>
          <div className="absolute bottom-2 right-3">
            <ClassSetupWarningBadge issues={setupIssues} />
          </div>
        </>
      )}
    </div>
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
  const selectedProgramQuery = useApiResource(
    (signal) => programsApi.get(programId!, { signal }),
    [programId],
    {
      queryKey: coordinatorQueryKeys.programs.detail(programId ?? 0),
      enabled: Number.isSafeInteger(programId) && (programId ?? 0) > 0,
    },
  );
  const [courseScope, setCourseScope] = useState({
    programId,
    page: 1,
    search: "",
  });
  const coursePage = courseScope.programId === programId ? courseScope.page : 1;
  const courseSearch =
    courseScope.programId === programId ? courseScope.search : "";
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
      coursesApi.list(
        {
          programId,
          pageNumber: coursePage,
          pageSize: 20,
          search: courseSearch || undefined,
        },
        { signal },
      ),
    [programId, coursePage, courseSearch],
    {
      queryKey: coordinatorQueryKeys.courses.list([
        "navigator-filter",
        programId,
        coursePage,
        courseSearch,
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
  const selectionNotice = getClassNavigatorNotice({
    selectedClassId,
    pageNumber,
    page: data,
    loading,
    failed: Boolean(error),
  });

  const selectedCourseInList = pageItems(coursesQuery.data).find(
    (c) => String(c.id) === courseFilter,
  );
  const selectedCourseInClasses = classes.find(
    (c) => String(c.courseId) === courseFilter,
  );
  const selectedCourseId = Number(courseFilter);
  const selectedCourseQuery = useApiResource(
    (signal) => coursesApi.get(selectedCourseId, { signal }),
    [selectedCourseId],
    {
      queryKey: coordinatorQueryKeys.courses.detail(selectedCourseId),
      enabled:
        Number.isSafeInteger(selectedCourseId) &&
        selectedCourseId > 0 &&
        !selectedCourseInList &&
        !selectedCourseInClasses,
    },
  );
  const selectedCourseLabel = selectedCourseInList
    ? selectedCourseInList.programName
      ? `${selectedCourseInList.name} · ${selectedCourseInList.programName}`
      : selectedCourseInList.name
    : selectedCourseInClasses
      ? `${selectedCourseInClasses.courseName} · ${selectedCourseInClasses.programName}`
      : selectedCourseQuery.data?.id === selectedCourseId
        ? `${selectedCourseQuery.data.name} · ${selectedCourseQuery.data.programName}`
        : selectedCourseQuery.loading
          ? "Loading selected course…"
          : `Course #${courseFilter}`;

  return (
    <div
      role="region"
      aria-label="Class directory"
      className="flex h-full min-h-0 flex-col border-r border-line bg-white"
    >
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
                  : setupIssue === "Mentor"
                    ? "Mentor issues"
                    : setupIssue === "Period"
                      ? "Delivery dates need attention"
                      : "Missing schedule"}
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
          <div className="flex items-center justify-between gap-2 rounded-lg bg-brand-50/80 px-2.5 py-1.5 text-xs text-brand-900 border border-brand-100">
            <span
              className="truncate font-medium text-[11px]"
              title={classes[0]?.programName || selectedProgramQuery.data?.name}
            >
              Program:{" "}
              {classes[0]?.programName ||
                selectedProgramQuery.data?.name ||
                (selectedProgramQuery.loading
                  ? "Loading program…"
                  : `#${programId}`)}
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
              className="shrink-0 text-brand-700 hover:text-brand-900 hover:underline text-[11px]"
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
          <CoordinatorSelectDropdown<string>
            value={courseFilter}
            onChange={(val) => updateFilter("courseId", val)}
            ariaLabel="Filter classes by course"
            options={[
              { value: "", label: "All courses" },
              ...(courseFilter && !selectedCourseInList
                ? [
                    {
                      value: courseFilter,
                      label: selectedCourseLabel,
                    },
                  ]
                : []),
              ...pageItems(coursesQuery.data).map((c) => ({
                value: String(c.id),
                label: c.programName ? `${c.name} · ${c.programName}` : c.name,
              })),
            ]}
            size="sm"
            className="min-w-0 flex-1"
          />
          <CoordinatorSelectDropdown<string>
            value={statusFilter}
            onChange={(val) => updateFilter("status", val)}
            ariaLabel="Filter classes by status"
            options={STATUS_OPTIONS}
            size="sm"
            align="right"
            className="min-w-0 flex-1"
          />
        </div>
        {coursesQuery.error && (
          <ErrorState
            error={coursesQuery.error}
            onRetry={coursesQuery.reload}
          />
        )}
        {selectedCourseQuery.error &&
          !selectedCourseInList &&
          !selectedCourseInClasses && (
            <ErrorState
              error={selectedCourseQuery.error}
              onRetry={selectedCourseQuery.reload}
            />
          )}
        {((coursesQuery.data?.totalPages || 1) > 1 ||
          coursePage > 1 ||
          courseSearch) && (
          <div className="space-y-2">
            <input
              type="search"
              aria-label="Search course filter options"
              value={courseSearch}
              onChange={(event) =>
                setCourseScope({
                  programId,
                  page: 1,
                  search: event.target.value,
                })
              }
              placeholder="Find a course…"
              className="w-full text-xs"
            />
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <button
                type="button"
                disabled={coursePage <= 1 || coursesQuery.refreshing}
                onClick={() =>
                  setCourseScope({
                    programId,
                    page: coursePage - 1,
                    search: courseSearch,
                  })
                }
              >
                Previous courses
              </button>
              <span>
                {coursePage} / {coursesQuery.data?.totalPages || 1}
              </span>
              <button
                type="button"
                disabled={
                  coursePage >= (coursesQuery.data?.totalPages || 1) ||
                  coursesQuery.refreshing
                }
                onClick={() =>
                  setCourseScope({
                    programId,
                    page: coursePage + 1,
                    search: courseSearch,
                  })
                }
              >
                More courses
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Keep selection context visible independently of directory scrolling/loading. */}
      {selectionNotice && (
        <p
          role="status"
          aria-label="Selected class visibility"
          aria-atomic="true"
          className="mx-2 mt-2 shrink-0 rounded-lg border border-line/70 bg-slate-50 px-2.5 py-1.5 text-[11px] leading-snug text-ink-muted"
        >
          {classNavigatorNoticeMessages[selectionNotice]}
        </p>
      )}

      {/* ── Class list ── */}
      <div className="min-h-0 flex-1 overflow-y-auto p-2" aria-busy={loading}>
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
          variant="docked"
        />
      )}
    </div>
  );
}
