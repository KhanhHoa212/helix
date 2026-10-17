import React, { useState, useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  Clock,
  Layers,
  LayoutGrid,
  List,
  Search,
  Users,
  X,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { useAuth } from "@/features/auth/AuthContext";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type { ClassRecord, ClassStatus } from "@/features/coordinator/types";

export default function MyClassesPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const mentorId = user?.id;

  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [statusFilter, setStatusFilter] = useState<ClassStatus | "">("");
  const [search, setSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const resource = useApiResource(
    (signal) =>
      classesApi.list(
        {
          search: search || undefined,
          status: statusFilter || undefined,
          pageNumber,
          pageSize,
          mentorId,
        },
        { signal },
      ),
    [search, statusFilter, pageNumber, pageSize, mentorId],
  );

  const classes: ClassRecord[] = useMemo(
    () => pageItems(resource.data),
    [resource.data],
  );

  // Compute summary metrics from loaded classes & server total
  const stats = useMemo(() => {
    const totalCount = resource.data?.totalCount ?? classes.length;
    const totalStudents = classes.reduce(
      (sum, c) => sum + (c.activeEnrollmentsCount || 0),
      0,
    );
    const upcomingSessions = classes.reduce(
      (sum, c) => sum + (c.upcomingSessionsCount || 0),
      0,
    );
    return { totalCount, totalStudents, upcomingSessions };
  }, [resource.data, classes]);

  const columns: DataTableColumn<ClassRecord>[] = [
    {
      key: "name",
      label: "Class & Course",
      render: (row) => (
        <div className="py-1">
          <div className="font-bold text-ink text-sm hover:text-brand-700 transition-colors">
            {row.name}
          </div>
          <div className="text-xs text-brand-700 font-medium">
            {row.courseName}
            {row.programName ? (
              <span className="text-ink-muted font-normal">
                {" "}
                • {row.programName}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: "enrollment",
      label: "Enrollment",
      render: (row) => {
        const percent = Math.min(
          100,
          Math.round(
            ((row.activeEnrollmentsCount || 0) / (row.capacity || 1)) * 100,
          ),
        );
        return (
          <div className="w-36 space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>
                {row.activeEnrollmentsCount} / {row.capacity}
              </span>
              <span className="text-[11px] text-ink-muted font-normal">
                {percent}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "schedule",
      label: "Next Session",
      render: (row) => (
        <div className="text-xs">
          {row.nextSessionDate ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-800 bg-brand-50 px-2.5 py-1 rounded-md border border-brand-200/70">
              <Clock className="h-3 w-3 text-brand-600 shrink-0" />
              {row.nextSessionDate}
              {row.nextSessionStartTime && ` • ${row.nextSessionStartTime}`}
            </span>
          ) : (
            <span className="text-ink-muted font-normal flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              {row.sessionsCount || 0} scheduled
            </span>
          )}
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="text-right">
          <Button
            size="sm"
            variant="outline"
            icon={ArrowRight}
            onClick={() => navigate(`/mentor/classes/${row.id}`)}
            className="hover:border-brand-500 hover:text-brand-700"
          >
            Workspace
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Sleek, Compact Page Header (Evon UI/UX standard: h1 text-xl, no bloated banners) */}
      <header className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 pb-1 border-b border-line/60">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-ink">
              My Classes
            </h1>
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-brand-50 text-brand-800 border border-brand-200/70">
              {stats.totalCount} {stats.totalCount === 1 ? "Class" : "Classes"}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-ink-muted">
            Active workspaces, session schedules, and student rosters under your
            mentor supervision.
          </p>
        </div>

        {/* Compact, High-Contrast Metrics Cluster (Eliminates dull washed-out boxes) */}
        <div className="grid w-full min-w-0 grid-cols-3 gap-2 xl:w-auto [&>div]:min-w-0 [&>div]:flex-col [&>div]:items-start sm:[&>div]:flex-row sm:[&>div]:items-center">
          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-1.5 shadow-2xs">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <Layers className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-ink-muted leading-none">
                Classes
              </div>
              <div className="text-sm font-extrabold text-ink mt-0.5 leading-none">
                {stats.totalCount}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-1.5 shadow-2xs">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Users className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-ink-muted leading-none">
                Students · page
              </div>
              <div className="text-sm font-extrabold text-emerald-800 mt-0.5 leading-none">
                {stats.totalStudents}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 rounded-xl border border-line bg-white px-3 py-1.5 shadow-2xs">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
              <CalendarDays className="h-3.5 w-3.5" />
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold tracking-wider text-ink-muted leading-none">
                Upcoming · page
              </div>
              <div className="text-sm font-extrabold text-amber-800 mt-0.5 leading-none">
                {stats.upcomingSessions}
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* 2. Control Bar: Unified Filter Tabs + Search + View Mode Switcher */}
      <div className="flex min-w-0 flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
        {/* Status Filter Tabs */}
        <div className="inline-flex max-w-full items-center overflow-x-auto p-1 rounded-xl border border-line bg-surface-muted self-start shadow-2xs">
          {[
            { id: "", label: "All Classes" },
            { id: "InProgress", label: "In Progress" },
            { id: "Upcoming", label: "Upcoming" },
            { id: "Completed", label: "Completed" },
          ].map((tab) => {
            const isSelected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id as ClassStatus | "");
                  setPageNumber(1);
                }}
                className={`min-h-8 shrink-0 whitespace-nowrap px-2 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150 ${
                  isSelected
                    ? "bg-white text-brand-900 shadow-xs border border-line/60"
                    : "text-ink-muted hover:text-ink hover:bg-white/60"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search Box & View Mode Toggle */}
        <div className="flex items-center gap-2.5">
          <div className="relative min-w-0 flex-1 xl:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-ink-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageNumber(1);
              }}
              placeholder="Search by class or course…"
              className="h-10 w-full pl-8 pr-10 text-base md:text-sm rounded-xl border border-line bg-white text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-700 transition-all shadow-2xs"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPageNumber(1);
                }}
                className="absolute inset-y-0 right-1 my-auto inline-flex h-8 w-8 items-center justify-center text-ink-muted hover:text-ink"
                aria-label="Clear search"
                title="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center rounded-xl border border-line bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              title="Grid View"
              onClick={() => setViewMode("grid")}
              className={`inline-flex h-8 w-8 items-center justify-center p-1.5 rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-brand-50 text-brand-800 font-bold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Table View"
              onClick={() => setViewMode("table")}
              className={`inline-flex h-8 w-8 items-center justify-center p-1.5 rounded-lg transition-colors ${
                viewMode === "table"
                  ? "bg-brand-50 text-brand-800 font-bold"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 3. Content Area */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-dark bg-white p-12 text-center shadow-2xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700 mb-3">
            <BookOpen className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-ink">No classes found</h3>
          <p className="text-xs text-ink-muted mt-1 max-w-sm mx-auto">
            {search || statusFilter
              ? "No classes match your current search query or filter selection."
              : "No teaching classes have been assigned to your mentor account yet."}
          </p>
          {(search || statusFilter) && (
            <Button
              size="sm"
              variant="outline"
              className="mt-4"
              onClick={() => {
                setSearch("");
                setStatusFilter("");
                setPageNumber(1);
              }}
            >
              Reset Filters
            </Button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* Rich Class Cards Grid — High contrast, crisp typography, no muddy gradients */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {classes.map((c) => {
            const enrollmentPercent = Math.min(
              100,
              Math.round(
                ((c.activeEnrollmentsCount || 0) / (c.capacity || 1)) * 100,
              ),
            );

            return (
              <div
                key={c.id}
                className="group relative flex flex-col rounded-2xl border border-line bg-white p-5 shadow-xs hover:border-brand-500 hover:shadow-md transition-all duration-200"
              >
                {/* Top Meta: Level Tag + Status Badge */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-brand-50 text-brand-800 border border-brand-200/80">
                    {c.courseName ? c.courseName.slice(0, 24) : "General"}
                  </span>
                  <StatusBadge status={c.status || "Unknown"} />
                </div>

                {/* Class Title & Program Hierarchy */}
                <div className="mb-4">
                  <h3 className="text-base font-bold text-ink group-hover:text-brand-700 transition-colors line-clamp-1">
                    {c.name}
                  </h3>
                  <div className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                    {c.courseName}
                    {c.programName ? ` • ${c.programName}` : ""}
                  </div>
                </div>

                {/* Enrollment and capacity */}
                <div className="mb-4 rounded-xl border border-line/80 bg-surface-muted p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      <Users className="h-3.5 w-3.5 text-brand-700" />
                      Enrollment
                    </span>
                    <span className="font-extrabold text-ink">
                      {c.activeEnrollmentsCount}{" "}
                      <span className="text-ink-muted font-normal text-[11px]">
                        / {c.capacity} students
                      </span>
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-line/80">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-brand-700 to-brand-600 transition-all duration-300"
                      style={{ width: `${enrollmentPercent}%` }}
                    />
                  </div>
                </div>

                {/* Schedule and next session */}
                <div className="space-y-2 mb-5 text-xs">
                  {c.nextSessionDate ? (
                    <div className="flex items-center gap-2 rounded-xl bg-brand-50/80 border border-brand-200/80 px-3 py-2 text-brand-900 font-semibold">
                      <Clock className="h-3.5 w-3.5 text-brand-700 shrink-0" />
                      <span className="truncate">
                        Next: {c.nextSessionDate}
                        {c.nextSessionStartTime &&
                          ` at ${c.nextSessionStartTime}`}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-ink-muted px-1 py-1">
                      <Calendar className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                      <span>{c.sessionsCount || 0} sessions scheduled</span>
                    </div>
                  )}
                </div>

                {/* Footer Action */}
                <div className="mt-auto pt-3.5 border-t border-line/70 flex items-center justify-between gap-3">
                  <span className="text-[11px] font-semibold text-ink-muted">
                    Class ID: #{c.id}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigate(`/mentor/classes/${c.id}`)}
                    className="group/btn inline-flex min-h-8 items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-brand-700 hover:bg-brand-800 active:bg-brand-900 rounded-xl shadow-xs transition-all"
                  >
                    <span>Open Workspace</span>
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/btn:translate-x-0.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Dense Table View */
        <div className="rounded-2xl border border-line bg-white shadow-xs overflow-hidden">
          <DataTable
            columns={columns}
            rows={classes}
            emptyTitle="No assigned classes"
          />
        </div>
      )}

      {/* 4. Pagination */}
      {pageCount(resource.data) > 1 && (
        <Pagination
          page={pageNumber}
          totalPages={pageCount(resource.data)}
          totalCount={resource.data?.totalCount}
          pageSize={pageSize}
          onChange={(newPage) => setPageNumber(newPage)}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPageNumber(1);
          }}
        />
      )}
    </div>
  );
}
