import React, { useState, useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  GraduationCap,
  LayoutGrid,
  List,
  Search,
  Users,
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

  // Compute summary stats from loaded items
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
      label: "Class Name",
      render: (row) => (
        <div>
          <div className="font-bold text-ink">{row.name}</div>
          <div className="text-xs text-ink-3">
            {row.programName} • {row.courseName}
          </div>
        </div>
      ),
    },
    {
      key: "enrollment",
      label: "Enrollment",
      render: (row) => (
        <span className="text-xs font-semibold text-ink-2">
          {row.activeEnrollmentsCount} / {row.capacity} students
        </span>
      ),
    },
    {
      key: "schedule",
      label: "Schedule",
      render: (row) => (
        <div className="text-xs text-ink-2">
          {row.nextSessionDate ? (
            <span className="flex items-center gap-1 font-medium text-brand-700">
              <Calendar className="h-3 w-3" />
              {row.nextSessionDate}{" "}
              {row.nextSessionStartTime && `• ${row.nextSessionStartTime}`}
            </span>
          ) : (
            <span className="text-ink-3">No upcoming sessions</span>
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
        <Button
          size="sm"
          variant="primary"
          icon={ArrowRight}
          onClick={() => navigate(`/mentor/classes/${row.id}`)}
        >
          Open Workspace
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      {/* 1. Header Hero with Evon UI/UX standard */}
      <div className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-brand-50/70 via-surface to-surface p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-brand-800">
                <GraduationCap className="h-3.5 w-3.5" /> Mentor Workspace
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
              My Classes
            </h1>
            <p className="text-sm text-ink-2 max-w-xl">
              Manage your assigned classes, organize lesson sessions, distribute
              exercises, and evaluate student submissions.
            </p>
          </div>

          {/* Quick Metrics Cards */}
          <div className="grid grid-cols-3 gap-3 shrink-0">
            <div className="rounded-xl border border-line bg-surface p-3.5 text-center shadow-2xs">
              <div className="text-xs font-medium text-ink-3">
                Total Classes
              </div>
              <div className="mt-1 text-2xl font-black text-ink">
                {stats.totalCount}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5 text-center shadow-2xs">
              <div className="text-xs font-medium text-ink-3">Students</div>
              <div className="mt-1 text-2xl font-black text-brand-700">
                {stats.totalStudents}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3.5 text-center shadow-2xs">
              <div className="text-xs font-medium text-ink-3">Upcoming</div>
              <div className="mt-1 text-2xl font-black text-accent-600">
                {stats.upcomingSessions}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Controls Bar: Search, Status Filter, View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl border border-line bg-surface-2/60 self-start sm:self-auto">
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
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  isSelected
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-2 hover:text-ink hover:bg-surface/50"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Right tools: Search & View Mode Switcher */}
        <div className="flex items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-3 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPageNumber(1);
              }}
              placeholder="Search classes or courses…"
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-line bg-surface text-ink placeholder:text-ink-3 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-600 transition-all"
            />
          </div>

          <div className="flex items-center rounded-xl border border-line bg-surface p-0.5">
            <button
              type="button"
              title="Grid View"
              onClick={() => setViewMode("grid")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "grid"
                  ? "bg-brand-50 text-brand-800"
                  : "text-ink-3 hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              title="Table View"
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === "table"
                  ? "bg-brand-50 text-brand-800"
                  : "text-ink-3 hover:text-ink"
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
        <div className="rounded-2xl border border-dashed border-line bg-surface p-12 text-center">
          <BookOpen className="h-10 w-10 text-ink-3 mx-auto mb-3" />
          <h3 className="text-base font-bold text-ink">No classes found</h3>
          <p className="text-xs text-ink-2 mt-1 max-w-sm mx-auto">
            {search || statusFilter
              ? "Try clearing your search query or selecting a different status filter."
              : "No teaching classes have been assigned to your mentor account yet."}
          </p>
          {(search || statusFilter) && (
            <Button
              size="sm"
              variant="secondary"
              className="mt-4"
              onClick={() => {
                setSearch("");
                setStatusFilter("");
                setPageNumber(1);
              }}
            >
              Clear Filters
            </Button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* Rich Class Cards Grid */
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
                className="group relative flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-xs hover:border-brand-400 hover:shadow-md transition-all duration-200"
              >
                {/* Top Meta Header */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="truncate rounded-md bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800 border border-brand-100/80">
                    {c.courseName || "General Course"}
                  </span>
                  <StatusBadge status={c.status || "Unknown"} />
                </div>

                {/* Class Title */}
                <h3 className="text-lg font-bold text-ink group-hover:text-brand-700 transition-colors line-clamp-1 mb-1">
                  {c.name}
                </h3>
                <div className="text-xs text-ink-3 line-clamp-1 mb-4">
                  {c.programName || "General Program"}
                </div>

                {/* Enrollment Progress */}
                <div className="space-y-1.5 mb-4 rounded-xl bg-surface-2/50 p-3 border border-line/60">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-ink-2">
                      <Users className="h-3.5 w-3.5 text-ink-3" />
                      Enrollment
                    </span>
                    <span className="font-bold text-ink">
                      {c.activeEnrollmentsCount}{" "}
                      <span className="text-ink-3 font-normal">
                        / {c.capacity}
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-line/80">
                    <div
                      className="h-full rounded-full bg-brand-600 transition-all duration-300"
                      style={{ width: `${enrollmentPercent}%` }}
                    />
                  </div>
                </div>

                {/* Next Session or Schedule */}
                <div className="space-y-2 mb-5 text-xs text-ink-2">
                  <div className="flex items-center gap-2 text-ink-2">
                    <Calendar className="h-3.5 w-3.5 text-ink-3 shrink-0" />
                    <span className="truncate">
                      {c.sessionsCount || 0} sessions scheduled
                    </span>
                  </div>
                  {c.nextSessionDate && (
                    <div className="flex items-center gap-2 text-accent-700 font-semibold bg-accent-50/60 border border-accent-200/60 rounded-lg px-2.5 py-1">
                      <Clock className="h-3.5 w-3.5 shrink-0 text-accent-600" />
                      <span className="truncate">
                        Next: {c.nextSessionDate}{" "}
                        {c.nextSessionStartTime && `at ${c.nextSessionStartTime}`}
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Action Footer */}
                <div className="mt-auto pt-3 border-t border-line/60 flex items-center justify-between gap-3">
                  <span className="text-[11px] font-medium text-ink-3">
                    ID: #{c.id}
                  </span>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={ArrowRight}
                    onClick={() => navigate(`/mentor/classes/${c.id}`)}
                  >
                    Open Workspace
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Dense Table View */
        <DataTable
          columns={columns}
          rows={classes}
          emptyTitle="No assigned classes"
        />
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
