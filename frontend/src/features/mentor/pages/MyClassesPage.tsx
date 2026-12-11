import { formatDate } from "@/shared/utils/date";
import { useTranslation } from "@/shared/i18n";
import { mentorText } from "@/features/mentor/i18n";
import { useState, useMemo } from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  Layers,
  LayoutGrid,
  List,
  PlayCircle,
  Users,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import {
  Button,
  DataTable,
  SearchField,
  StatusBadge,
  type DataTableColumn,
} from "@/components/ui";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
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
import { cn } from "@/shared/utils/cn";

function formatShortTime(time?: string | null) {
  if (!time) return "";
  return time.slice(0, 5);
}

export default function MyClassesPage() {
  useTranslation("mentor");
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
        },
        { signal },
      ),
    [search, statusFilter, pageNumber, pageSize, mentorId],
  );

  const classes: ClassRecord[] = useMemo(
    () => pageItems(resource.data),
    [resource.data],
  );
  const totalCount = resource.data?.totalCount ?? classes.length;

  const statusTabs: SectionPillItem<ClassStatus | "">[] = [
    {
      key: "",
      label: mentorText("allClasses"),
      icon: Layers,
      tone: "brand",
      count: statusFilter === "" ? totalCount : undefined,
    },
    {
      key: "InProgress",
      label: mentorText("inProgress"),
      icon: PlayCircle,
      tone: "sky",
    },
    {
      key: "Upcoming",
      label: mentorText("upcoming"),
      icon: Clock,
      tone: "amber",
    },
    {
      key: "Completed",
      label: mentorText("completed"),
      icon: CheckCircle2,
      tone: "emerald",
    },
  ];

  const columns: DataTableColumn<ClassRecord>[] = [
    {
      key: "name",
      label: mentorText("classCourse"),
      render: (row) => (
        <div className="py-1">
          <div className="text-sm font-bold text-ink transition-colors hover:text-brand-700">
            {row.name}
          </div>
          <div className="text-xs font-medium text-ink-muted">
            {row.courseName}
            {row.programName ? ` · ${row.programName}` : ""}
          </div>
        </div>
      ),
    },
    {
      key: "enrollment",
      label: mentorText("enrollment"),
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
              <span className="tabular-nums">
                {row.activeEnrollmentsCount} / {row.capacity}
              </span>
              <span className="text-[11px] font-normal text-ink-muted tabular-nums">
                {percent}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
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
      label: mentorText("nextSession"),
      render: (row) => (
        <div className="text-xs">
          {row.nextSessionDate ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-muted/70 px-2.5 py-1 font-medium text-ink tabular-nums">
              <Clock className="h-3 w-3 shrink-0 text-brand-600" />
              {formatDate(row.nextSessionDate)}
              {row.nextSessionStartTime &&
                ` · ${formatShortTime(row.nextSessionStartTime)}`}
            </span>
          ) : (
            <span className="flex items-center gap-1 font-normal text-ink-muted">
              <Calendar className="h-3 w-3" />
              {row.sessionsCount || 0} {mentorText("scheduled")}
            </span>
          )}
        </div>
      ),
    },
    {
      key: "status",
      label: mentorText("status"),
      render: (row) => <StatusBadge status={row.status || "Unknown"} />,
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="text-right">
          <Button
            size="sm"
            variant="secondary"
            trailingIcon={<ArrowRight size={14} aria-hidden="true" />}
            onClick={() => navigate(`/mentor/classes/${row.id}`)}
          >
            {mentorText("openWorkspace")}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <WorkspacePageHeader
        title={mentorText("myClasses2")}
        count={totalCount}
        actions={
          <Button
            size="sm"
            variant="secondary"
            icon={CalendarDays}
            onClick={() => navigate("/mentor/timetable")}
          >
            {mentorText("viewTimetable")}
          </Button>
        }
      />

      {/* Synchronized colored-circle pill tabs + Search + Grid/Table switch */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <SectionPillTabs
          items={statusTabs}
          active={statusFilter}
          ariaLabel={mentorText("status")}
          onChange={(next) => {
            setStatusFilter(next);
            setPageNumber(1);
          }}
        />

        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1 xl:w-64">
            <SearchField
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPageNumber(1);
              }}
              placeholder={mentorText("searchByClassOrCourse")}
            />
          </div>

          <div className="inline-flex shrink-0 items-center rounded-xl border border-line bg-surface p-1">
            <button
              type="button"
              title={mentorText("gridView")}
              aria-label={mentorText("gridView")}
              onClick={() => setViewMode("grid")}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-lg transition-colors",
                viewMode === "grid"
                  ? "bg-brand-50 text-brand-700"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <LayoutGrid className="size-4" />
            </button>
            <button
              type="button"
              title={mentorText("tableView")}
              aria-label={mentorText("tableView")}
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-lg transition-colors",
                viewMode === "table"
                  ? "bg-brand-50 text-brand-700"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <List className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Content Area */}
      {resource.loading ? (
        <SkeletonState />
      ) : resource.error ? (
        <ErrorState error={resource.error} onRetry={resource.reload} />
      ) : classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line-dark bg-surface p-12 text-center">
          <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <BookOpen className="size-6" />
          </div>
          <h3 className="m-0 text-base font-bold text-ink">
            {mentorText("noClassesFound")}
          </h3>
          <p className="mx-auto mt-1 max-w-sm text-xs text-ink-muted">
            {search || statusFilter
              ? mentorText(
                  "noClassesMatchYourCurrentSearchQueryOrFilterSelection",
                )
              : mentorText(
                  "noTeachingClassesHaveBeenAssignedToYourMentorAccountYet",
                )}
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
              {mentorText("resetFilters2")}
            </Button>
          )}
        </div>
      ) : viewMode === "grid" ? (
        /* Student & Coordinator synchronized 3-column Class Cards */
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => {
            const totalSessions = c.sessionsCount || 0;
            const upcomingSessions = c.upcomingSessionsCount || 0;
            const doneSessions = Math.max(0, totalSessions - upcomingSessions);
            const sessionPercent =
              totalSessions > 0
                ? Math.min(
                    100,
                    Math.round((doneSessions / totalSessions) * 100),
                  )
                : 0;
            const isCompleted = c.status === "Completed";
            const isUpcoming = c.status === "Upcoming";
            const iconBg = isCompleted
              ? "bg-emerald-600 text-white"
              : isUpcoming
                ? "bg-amber-500 text-white"
                : "bg-brand-600 text-white";

            return (
              <article
                key={c.id}
                className="group flex min-w-0 flex-col rounded-2xl border border-line bg-surface p-5 transition-colors hover:border-brand-400"
              >
                {/* Header: 40px icon square + Class Name + Course Subtitle + Status */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "grid size-10 shrink-0 place-items-center rounded-xl",
                        iconBg,
                      )}
                    >
                      {isCompleted ? (
                        <CheckCircle2 size={18} aria-hidden="true" />
                      ) : (
                        <BookOpen size={18} aria-hidden="true" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <h3 className="m-0 truncate text-base font-bold text-ink transition-colors group-hover:text-brand-700">
                        {c.name}
                      </h3>
                      <p className="m-0 mt-0.5 truncate text-xs text-ink-muted">
                        {c.courseName}
                        {c.programName ? ` · ${c.programName}` : ""}
                      </p>
                    </div>
                  </div>
                  <StatusBadge status={c.status || "Unknown"} />
                </div>

                {/* Enrollment & Session progress matching Student Class Card */}
                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-muted">
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                      <Users
                        size={14}
                        className="text-ink-subtle"
                        aria-hidden="true"
                      />
                      <span className="tabular-nums">
                        {c.activeEnrollmentsCount}/{c.capacity}{" "}
                        {mentorText("students")}
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold text-ink">
                      {doneSessions}/{totalSessions}{" "}
                      <span className="font-normal text-ink-muted">
                        ({sessionPercent}%)
                      </span>
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className={cn(
                        "h-full rounded-full transition-all duration-300",
                        isCompleted ? "bg-emerald-600" : "bg-brand-600",
                      )}
                      style={{ width: `${sessionPercent}%` }}
                    />
                  </div>
                </div>

                {/* Next session meta row */}
                <div className="mt-3.5 flex items-center gap-1.5 text-xs text-ink-muted">
                  {c.nextSessionDate ? (
                    <>
                      <Clock
                        size={13}
                        className="shrink-0 text-brand-600"
                        aria-hidden="true"
                      />
                      <span className="truncate tabular-nums">
                        {mentorText("next2")}{" "}
                        <strong className="font-semibold text-ink">
                          {formatDate(c.nextSessionDate)}
                          {c.nextSessionStartTime
                            ? ` · ${formatShortTime(c.nextSessionStartTime)}`
                            : ""}
                        </strong>
                      </span>
                    </>
                  ) : (
                    <>
                      <Calendar
                        size={13}
                        className="shrink-0 text-ink-subtle"
                        aria-hidden="true"
                      />
                      <span>
                        {totalSessions} {mentorText("sessionsScheduled")}
                      </span>
                    </>
                  )}
                </div>

                {/* Footer buttons synced with Student card */}
                <div className="mt-auto flex items-center justify-between gap-2 pt-4">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={ClipboardList}
                    onClick={() =>
                      navigate(`/mentor/classes/${c.id}/attendance-history`)
                    }
                  >
                    {mentorText("attendance")}
                  </Button>
                  <Button
                    size="sm"
                    icon={ArrowRight}
                    onClick={() => navigate(`/mentor/classes/${c.id}`)}
                  >
                    {mentorText("openWorkspace")}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface">
          <DataTable
            columns={columns}
            rows={classes}
            emptyTitle={mentorText("noAssignedClasses")}
          />
        </div>
      )}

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
