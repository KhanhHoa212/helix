import { useEffect, useId, useMemo, useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  Clock,
  Layers,
  LayoutGrid,
  List,
  PlayCircle,
  RotateCcw,
  Search,
  UserRound,
  Users,
  X,
} from "lucide-react";
import { getLocale, useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatDate } from "@/shared/utils/date";
import { normalizeApiError } from "@/shared/api/apiError";
import { useDebounce } from "@/shared/hooks/useDebounce";
import {
  Badge,
  DataTable,
  statusTone,
  type DataTableColumn,
} from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import Pagination from "@/components/common/Pagination";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { hopeClassStatus, hopeProgramStatus } from "../display";
import {
  readHopeClassFilters,
  updateHopeFilters,
  type HopeClassStatusFilter,
} from "../filterState";
import { formatSchedule, formatTimeRange } from "../reportFormat";
import { classQuery } from "../reportQueries";
import type { HopeClassCard } from "../types";
import { cn } from "@/shared/utils/cn";

const STATUS_TABS: HopeClassStatusFilter[] = [
  "All",
  "InProgress",
  "Upcoming",
  "Completed",
];

const selectClassName =
  "h-10 w-full appearance-none rounded-xl border border-line bg-surface pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:border-line-dark focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20 disabled:cursor-not-allowed disabled:text-ink-subtle";

function ClassCard({
  card,
  onPreview,
}: {
  card: HopeClassCard;
  onPreview: (classId: number) => void;
}) {
  const progressPercent =
    card.totalSessions === 0
      ? 0
      : Math.round((card.heldSessions / card.totalSessions) * 100);
  const schedule = formatSchedule(card.schedule);
  const to = `/hope-school-rep/classes/${card.classId}`;
  const preview = () => onPreview(card.classId);
  const mentorInitial = card.mentorName
    ? card.mentorName.trim().charAt(0).toUpperCase()
    : null;

  return (
    <article className="group relative flex min-w-0 flex-col justify-between overflow-hidden rounded-2xl border border-line bg-surface shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
      <div className="flex-1 space-y-4 p-5">
        {/* Header: Class title & status badge */}
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h2
              className="line-clamp-2 min-w-0 break-words text-base font-bold text-ink transition-colors group-hover:text-brand-700"
              title={card.className}
            >
              <Link
                to={to}
                onMouseEnter={preview}
                onFocus={preview}
                className="focus:outline-none focus-visible:underline"
              >
                {card.className}
              </Link>
            </h2>
            <Badge
              tone={statusTone(card.status)}
              className="shrink-0 whitespace-nowrap"
            >
              {hopeClassStatus(card.status)}
            </Badge>
          </div>
          <p
            className="mt-1 line-clamp-1 text-xs text-ink-muted"
            title={`${card.courseName} · ${card.programName}`}
          >
            {card.courseName} ·{" "}
            <span className="text-ink-subtle">{card.programName}</span>
          </p>
        </div>

        {/* Mentor row */}
        <div className="flex items-center gap-2.5 rounded-xl bg-surface-muted/70 px-3 py-2 text-xs">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700">
            {mentorInitial ?? <UserRound size={12} />}
          </span>
          <span className="text-[11px] font-medium text-ink-subtle">
            Mentor:
          </span>
          <span className="min-w-0 truncate font-semibold text-ink">
            {card.mentorName ?? tr("hopeRep:mentorUnassigned")}
          </span>
        </div>

        {/* Core metrics: Hope Students & Sessions Progress */}
        <div className="grid grid-cols-2 gap-2.5">
          {/* Hope students highlight card */}
          <div className="flex flex-col justify-between rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
              <Users size={13} className="text-emerald-600" />
              <span>{tr("hopeRep:hopeStudentsCardLabel")}</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-xl font-black tabular-nums text-emerald-900">
                {card.hopeStudents}
              </span>
              <span className="text-[11px] font-medium text-emerald-700">
                {tr("hopeRep:classEnrolledRatio", {
                  total: card.activeEnrollments,
                })}
              </span>
            </div>
          </div>

          {/* Sessions progress card */}
          <div className="flex flex-col justify-between rounded-xl border border-line bg-slate-50/70 p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-ink-subtle">
                {tr("hopeRep:classProgress")}
              </span>
              <span className="font-bold tabular-nums text-ink">
                {progressPercent}%
              </span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-1">
              <span className="text-sm font-bold tabular-nums text-ink">
                {card.heldSessions}
              </span>
              <span className="text-[11px] text-ink-muted">
                {tr("hopeRep:classSessionsRatio", {
                  total: card.totalSessions,
                })}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div
                className="h-full rounded-full bg-brand-600 transition-all duration-300"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Schedule & Next session info */}
        <div className="space-y-1.5 border-t border-line-light pt-3 text-xs text-ink-muted">
          <p className="flex items-center gap-2">
            <CalendarClock size={13} className="shrink-0 text-ink-subtle" />
            <span className="truncate text-ink-muted" title={schedule ?? ""}>
              {schedule ?? tr("hopeRep:scheduleUnknown")}
            </span>
          </p>
          {card.nextSession ? (
            <p className="flex items-center gap-2 font-medium text-brand-800">
              <Clock size={13} className="shrink-0 text-brand-600" />
              <span className="truncate">
                {tr("hopeRep:nextLesson", {
                  date: formatDate(card.nextSession.date),
                  time: formatTimeRange(
                    card.nextSession.startTime,
                    card.nextSession.endTime,
                  ),
                })}
              </span>
            </p>
          ) : null}
        </div>
      </div>

      {/* Card action footer */}
      <div className="border-t border-line bg-slate-50/40 px-5 py-3">
        <Link
          to={to}
          onMouseEnter={preview}
          onFocus={preview}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-line bg-white py-2 text-xs font-semibold text-ink shadow-2xs transition-all duration-150 group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white"
        >
          <span>{tr("hopeRep:openClass")}</span>
          <ArrowRight
            size={13}
            className="transition-transform duration-150 group-hover:translate-x-0.5"
          />
        </Link>
      </div>
    </article>
  );
}

/** Classes holding Hope School students, each opening a read-only class workspace. */
export default function HopeSchoolClassesPage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const filters = readHopeClassFilters(searchParams);
  const debouncedSearch = useDebounce(filters.search, 300);
  const searchId = useId();
  const programFilterId = useId();
  const courseFilterId = useId();

  const change = (patch: Record<string, string | null>, resetPage = true) =>
    setSearchParams((current) => updateHopeFilters(current, patch, resetPage), {
      replace: true,
      preventScrollReset: true,
    });

  const options = useQuery({
    queryKey: ["hope-school", user?.id, "programs", "filter-options"],
    queryFn: ({ signal }) => hopeSchoolApi.getFilterOptions(signal),
    staleTime: 5 * 60 * 1000,
  });
  const programs = options.data ?? [];
  const selectedProgram = programs.find((p) => p.id === filters.programId);

  const classes = useQuery({
    queryKey: [
      "hope-school",
      user?.id,
      "classes",
      "list",
      debouncedSearch.trim(),
      filters.status,
      filters.programId,
      filters.courseId,
      filters.page,
      filters.pageSize,
    ],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getClasses(
        {
          searchTerm: debouncedSearch.trim() || undefined,
          status: filters.status === "All" ? undefined : filters.status,
          programId: filters.programId,
          courseId: filters.courseId,
          pageNumber: filters.page,
          pageSize: filters.pageSize,
        },
        signal,
      ),
    // Paging and filtering keep the current cards on screen until the next page arrives.
    placeholderData: keepPreviousData,
  });
  const data = classes.data;
  const totalCount = data?.totalCount ?? 0;

  // A copied URL or a shrinking result set can leave the page past the end.
  const lastPage = data ? Math.max(1, data.totalPages) : null;
  useEffect(() => {
    if (lastPage === null || filters.page <= lastPage) return;
    setSearchParams(
      (current) =>
        updateHopeFilters(current, { page: String(lastPage) }, false),
      { replace: true, preventScrollReset: true },
    );
  }, [lastPage, filters.page, setSearchParams]);

  const hasFilters =
    Boolean(filters.search.trim()) ||
    filters.status !== "All" ||
    filters.programId !== undefined;
  const preview = (classId: number) =>
    void queryClient.prefetchQuery(classQuery(user?.id, classId));

  const stats = useMemo(() => {
    const items = data?.items ?? [];
    const totalHopeStudents = items.reduce(
      (sum, c) => sum + (c.hopeStudents || 0),
      0,
    );
    const totalHeldSessions = items.reduce(
      (sum, c) => sum + (c.heldSessions || 0),
      0,
    );
    return { totalHopeStudents, totalHeldSessions };
  }, [data?.items]);

  const columns: DataTableColumn<HopeClassCard>[] = [
    {
      key: "name",
      label: tr("hopeRep:classCourse"),
      render: (row) => (
        <div className="py-1">
          <Link
            to={`/hope-school-rep/classes/${row.classId}`}
            onMouseEnter={() => preview(row.classId)}
            onFocus={() => preview(row.classId)}
            className="font-bold text-ink text-sm hover:text-brand-700 transition-colors"
          >
            {row.className}
          </Link>
          <div className="text-xs text-brand-700 font-medium">
            {row.courseName}
            {row.programName ? (
              <span className="text-ink-muted font-normal">
                {" "}
                · {row.programName}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: "mentor",
      label: "Mentor",
      render: (row) => (
        <div className="flex items-center gap-2 text-xs">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-100 text-[11px] font-semibold text-brand-700">
            {row.mentorName ? (
              row.mentorName.trim().charAt(0).toUpperCase()
            ) : (
              <UserRound size={12} />
            )}
          </span>
          <span className="font-medium text-ink">
            {row.mentorName || tr("hopeRep:mentorUnassigned")}
          </span>
        </div>
      ),
    },
    {
      key: "hopeStudents",
      label: tr("hopeRep:hopeStudentsCardLabel"),
      render: (row) => {
        const percent = Math.min(
          100,
          Math.round(
            ((row.activeEnrollments || 0) / (row.capacity || 1)) * 100,
          ),
        );
        return (
          <div className="w-36 space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
              <span>
                {row.hopeStudents}{" "}
                <span className="text-emerald-600 font-normal">
                  (
                  {tr("hopeRep:classEnrolledRatio", {
                    total: row.activeEnrollments,
                  })}
                  )
                </span>
              </span>
              <span className="text-[11px] text-ink-muted font-normal">
                {percent}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        );
      },
    },
    {
      key: "progress",
      label: tr("hopeRep:classProgress"),
      render: (row) => {
        const percent =
          row.totalSessions === 0
            ? 0
            : Math.round((row.heldSessions / row.totalSessions) * 100);
        return (
          <div className="w-32 space-y-1">
            <div className="flex items-center justify-between text-xs font-semibold text-ink">
              <span>
                {row.heldSessions} / {row.totalSessions}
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
      label: tr("hopeRep:classSchedule"),
      render: (row) => {
        const schedule = formatSchedule(row.schedule);
        return (
          <div className="text-xs space-y-0.5">
            {row.nextSession ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-brand-800 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-200/70">
                <Clock className="h-3 w-3 text-brand-600 shrink-0" />
                {formatDate(row.nextSession.date)}
              </span>
            ) : schedule ? (
              <span className="text-ink-muted flex items-center gap-1">
                <CalendarClock className="h-3 w-3 text-ink-subtle shrink-0" />
                <span className="truncate max-w-[140px]" title={schedule}>
                  {schedule}
                </span>
              </span>
            ) : (
              <span className="text-ink-subtle">—</span>
            )}
          </div>
        );
      },
    },
    {
      key: "status",
      label: tr("hopeRep:status"),
      render: (row) => (
        <Badge
          tone={statusTone(row.status)}
          className="shrink-0 whitespace-nowrap"
        >
          {hopeClassStatus(row.status)}
        </Badge>
      ),
    },
    {
      key: "actions",
      label: "",
      render: (row) => (
        <div className="text-right">
          <Link
            to={`/hope-school-rep/classes/${row.classId}`}
            onMouseEnter={() => preview(row.classId)}
            onFocus={() => preview(row.classId)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink shadow-2xs hover:border-brand-600 hover:bg-brand-50 hover:text-brand-700 transition-all"
          >
            <span>{tr("hopeRep:openClass")}</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* 1. Modern Executive Header */}
      <header
        aria-labelledby="classes-heading"
        aria-busy={classes.isPending}
        className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6 shadow-2xs"
      >
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-brand-700 px-4 py-3 text-white">
            <span className="text-xl font-semibold leading-none tabular-nums sm:text-2xl">
              {totalCount.toLocaleString(getLocale())}
            </span>
            <span className="text-xs font-medium">
              {hasFilters ? tr("hopeRep:matching") : tr("hopeRep:classes")}
            </span>
          </div>
          <div className="min-w-0">
            <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              <Link
                to="/hope-school-rep"
                className="transition-colors hover:text-brand-700"
              >
                {tr("hopeRep:overview")}
              </Link>
              <span>/</span>
              <span className="text-brand-700">
                {tr("hopeRep:classesTitle")}
              </span>
            </div>
            <h1
              id="classes-heading"
              className="text-xl font-bold tracking-tight text-ink sm:text-2xl"
            >
              {tr("hopeRep:classesTitle")}
            </h1>
            <p className="mt-0.5 text-xs sm:text-sm text-ink-muted">
              {tr("hopeRep:classesIntro")}
            </p>
          </div>
        </div>

        {/* Summary metric box on right */}
        <div className="min-w-0 rounded-xl bg-brand-50 px-4 py-2 lg:w-80 lg:shrink-0">
          <dl
            aria-describedby="class-summary-scope"
            className="grid min-w-0 grid-cols-2 divide-x divide-line text-center"
          >
            <div className="flex min-w-0 flex-col gap-1 pr-3">
              <dt className="text-xs font-medium leading-4 text-ink-muted">
                {tr("hopeRep:hopeStudentsCardLabel")}
              </dt>
              <dd className="order-first break-words text-xl font-semibold leading-none text-brand-800 tabular-nums">
                {stats.totalHopeStudents.toLocaleString(getLocale())}
              </dd>
            </div>
            <div className="flex min-w-0 flex-col gap-1 pl-3">
              <dt className="text-xs font-medium leading-4 text-ink-muted">
                {tr("hopeRep:classProgress")}
              </dt>
              <dd className="order-first break-words text-xl font-semibold leading-none text-brand-800 tabular-nums">
                {stats.totalHeldSessions.toLocaleString(getLocale())}
              </dd>
            </div>
          </dl>
          <p
            id="class-summary-scope"
            className="mt-1 text-center text-xs leading-4 text-ink-muted"
          >
            {tr("hopeRep:onThisPage")}
          </p>
        </div>
      </header>

      {/* 2. Unified Control Bar: SectionPillTabs + Search + Dropdowns + View Mode */}
      <div className="flex min-w-0 flex-col xl:flex-row xl:items-center justify-between gap-3 pt-1">
        {/* Status Filter Tabs (1:1 parity with Coordinator & Mentor) + Count */}
        <div className="flex flex-wrap items-center gap-3">
          <SectionPillTabs
            ariaLabel={tr("hopeRep:classesTitle")}
            active={filters.status}
            items={STATUS_TABS.map(
              (value): SectionPillItem<HopeClassStatusFilter> => {
                const meta =
                  value === "All"
                    ? { icon: Layers, tone: "brand" as const }
                    : value === "InProgress"
                      ? { icon: PlayCircle, tone: "emerald" as const }
                      : value === "Upcoming"
                        ? { icon: Clock, tone: "amber" as const }
                        : { icon: CheckCircle2, tone: "slate" as const };
                return {
                  key: value,
                  label:
                    value === "All"
                      ? tr("hopeRep:allClasses")
                      : hopeClassStatus(value),
                  icon: meta.icon,
                  tone: meta.tone,
                };
              },
            )}
            onChange={(value) =>
              change({ status: value === "All" ? null : value })
            }
          />
          {data ? (
            <p role="status" className="text-xs font-semibold text-ink-muted">
              {tr("hopeRep:classesFound", { count: totalCount })}
            </p>
          ) : null}
        </div>

        {/* Search, Dropdowns, Reset, & View Mode Switcher */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Search Box */}
          <div className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-none">
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchId}
              type="search"
              value={filters.search}
              onChange={(e) => change({ search: e.target.value })}
              placeholder={tr("hopeRep:classesSearch")}
              className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-8 text-xs font-medium text-ink placeholder:text-ink-subtle shadow-2xs focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
            {filters.search ? (
              <button
                type="button"
                onClick={() => change({ search: null })}
                aria-label={tr("hopeRep:clearSearch")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-subtle hover:bg-slate-200 hover:text-ink"
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          {/* Program Filter */}
          <div className="relative w-full sm:w-44">
            <label htmlFor={programFilterId} className="sr-only">
              {tr("hopeRep:filterProgram")}
            </label>
            <select
              id={programFilterId}
              value={filters.programId ?? ""}
              disabled={options.isPending || options.isError}
              onChange={(e) =>
                change({ programId: e.target.value || null, courseId: null })
              }
              className={selectClassName}
            >
              <option value="">{tr("hopeRep:allPrograms")}</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.status === "Completed"
                    ? `${p.name} (${hopeProgramStatus(p.status)})`
                    : p.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
          </div>

          {/* Course Filter */}
          <div className="relative w-full sm:w-44">
            <label htmlFor={courseFilterId} className="sr-only">
              {tr("hopeRep:filterCourse")}
            </label>
            <select
              id={courseFilterId}
              value={filters.courseId ?? ""}
              disabled={!selectedProgram}
              onChange={(e) => change({ courseId: e.target.value || null })}
              className={selectClassName}
            >
              <option value="">
                {selectedProgram
                  ? tr("hopeRep:allCourses")
                  : tr("hopeRep:selectProgramFirst")}
              </option>
              {(selectedProgram?.courses ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
          </div>

          {/* Reset Filters */}
          {hasFilters ? (
            <button
              type="button"
              onClick={() =>
                change({
                  search: null,
                  status: null,
                  programId: null,
                  courseId: null,
                })
              }
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink-muted hover:border-slate-300 hover:text-ink shadow-2xs"
            >
              <RotateCcw size={13} />
              {tr("hopeRep:reset")}
            </button>
          ) : null}

          {/* View Mode Toggle: Grid vs Table */}
          <div className="flex items-center rounded-xl border border-line bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              title={tr("hopeRep:gridView")}
              onClick={() => setViewMode("grid")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center p-1.5 rounded-lg transition-colors",
                viewMode === "grid"
                  ? "bg-brand-50 text-brand-800 font-bold"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              title={tr("hopeRep:tableView")}
              onClick={() => setViewMode("table")}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center p-1.5 rounded-lg transition-colors",
                viewMode === "table"
                  ? "bg-brand-50 text-brand-800 font-bold"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {classes.isPending ? (
        <LoadingState label={tr("hopeRep:classesLoading")} />
      ) : null}
      {classes.isError ? (
        <ErrorState
          error={normalizeApiError(classes.error)}
          onRetry={() => void classes.refetch()}
        />
      ) : null}
      {data && totalCount === 0 ? (
        <EmptyState
          title={
            hasFilters
              ? tr("hopeRep:noMatchingClasses")
              : tr("hopeRep:noClassesYet")
          }
          description={
            hasFilters
              ? tr("hopeRep:adjustFilters")
              : tr("hopeRep:noClassesYetHelp")
          }
        />
      ) : null}

      {/* Main Classes Presentation (Grid or Table) */}
      {data && data.items.length > 0 ? (
        viewMode === "grid" ? (
          <div
            className={`grid gap-4 sm:grid-cols-2 xl:grid-cols-3 ${
              classes.isPlaceholderData ? "opacity-60" : ""
            }`}
            aria-busy={classes.isPlaceholderData}
          >
            {data.items.map((card) => (
              <ClassCard key={card.classId} card={card} onPreview={preview} />
            ))}
          </div>
        ) : (
          <div
            className={`overflow-hidden rounded-2xl border border-line bg-white shadow-2xs ${
              classes.isPlaceholderData ? "opacity-60" : ""
            }`}
            aria-busy={classes.isPlaceholderData}
          >
            <DataTable rows={data.items} columns={columns} />
          </div>
        )
      ) : null}

      {data && totalCount > 0 ? (
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-2xs">
          <Pagination
            page={filters.page}
            totalPages={data.totalPages}
            totalCount={totalCount}
            pageSize={filters.pageSize}
            onChange={(value) => change({ page: String(value) }, false)}
            onPageSizeChange={(value) => change({ pageSize: String(value) })}
          />
        </div>
      ) : null}
    </div>
  );
}
