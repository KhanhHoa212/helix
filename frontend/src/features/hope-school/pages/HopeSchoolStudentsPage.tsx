import { readHopeStudentFilters, updateHopeFilters } from "../filterState";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import { hopeAccountStatus, hopeProgramStatus } from "../display";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { toast } from "@/shared/utils/toast";
import { useEffect, useId, useState } from "react";
import { formatNumber } from "@/shared/i18n/formatting";
import StudentAvatar from "../components/StudentAvatar";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  CheckCircle2,
  Clock,
  GraduationCap,
  FileSpreadsheet,
  X,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Download,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { Badge, statusTone } from "@/components/ui";
import {
  LoadingState,
  ErrorState,
  EmptyState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import StudentDetailModal from "../components/StudentDetailModal";
import { downloadBlob } from "@/shared/utils/downloadFile";

/** Classes listed per row; the rest are one click away in the student detail. */
const PLACEMENT_PREVIEW_LIMIT = 2;
/** Mirrors ExportHopeSchoolStudentsQueryHandler.MaxRows on the server. */
const STUDENT_EXPORT_LIMIT = 5000;

export default function HopeSchoolStudentsPage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readHopeStudentFilters(searchParams);
  const [selectedStudentId, setSelectedStudentId] = useState<number | null>(
    null,
  );
  const searchTerm = filters.search;
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const placementStatus = filters.status;
  const courseId = filters.courseId;
  const pageNumber = filters.page;
  const pageSize = filters.pageSize;
  const enrollmentFiltersDisabled = placementStatus === "Unassigned";
  const searchInputId = useId(),
    programFilterId = useId(),
    courseFilterId = useId();
  // Same cache entry as the dashboard; supplies the placement tab counts.
  const { data: summary } = useQuery({
    queryKey: ["hope-school", user?.id, "summary"],
    queryFn: ({ signal }) => hopeSchoolApi.getSummary(signal),
    staleTime: 60 * 1000,
  });
  const {
    data: programs = [],
    isLoading: lookupLoading,
    isError: lookupError,
    refetch: refetchLookup,
  } = useQuery({
    // Filters include Completed programs; the import picker's lookup does not.
    queryKey: ["hope-school", user?.id, "programs", "filter-options"],
    queryFn: ({ signal }) => hopeSchoolApi.getFilterOptions(signal),
    staleTime: 5 * 60 * 1000,
  });
  const courseProgram = courseId
    ? programs.find((program) =>
        program.courses.some((course) => course.id === courseId),
      )
    : undefined;
  const programId = courseId ? courseProgram?.id : filters.programId;
  const selectedProgram = programs.find((program) => program.id === programId);
  const availableCourses = selectedProgram?.courses ?? [];
  const selectedCourseName = courseProgram?.courses.find(
    (course) => course.id === courseId,
  )?.name;
  const changeFilters = (
    patch: Record<string, string | null>,
    resetPage = true,
  ) =>
    setSearchParams((current) => updateHopeFilters(current, patch, resetPage), {
      replace: true,
      preventScrollReset: true,
    });
  // A URL copied before normalization must not issue an impossible enrollment query.
  useEffect(() => {
    if (!filters.scopeConflict) return;
    setSearchParams(
      (current) =>
        updateHopeFilters(current, { programId: null, courseId: null }),
      { replace: true, preventScrollReset: true },
    );
  }, [filters.scopeConflict, setSearchParams]);
  const {
    data: studentsData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "hope-school",
      user?.id,
      "students",
      debouncedSearchTerm,
      placementStatus,
      programId,
      courseId,
      pageNumber,
      pageSize,
    ],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getStudents(
        {
          searchTerm: debouncedSearchTerm.trim() || undefined,
          placementStatus:
            placementStatus === "All" ? undefined : placementStatus,
          programId,
          courseId,
          pageNumber,
          pageSize,
        },
        signal,
      ),
  });
  const handleSearchChange = (value: string) =>
    changeFilters({ search: value });
  const handlePlacementChange = (value: string) =>
    changeFilters({ status: value === "All" ? null : value });
  const handleProgramChange = (value: string) =>
    changeFilters({ programId: value || null, courseId: null });
  const handleCourseChange = (value: string) =>
    changeFilters({
      courseId: value || null,
      programId: programId ? String(programId) : null,
    });
  const handleClearFilters = () =>
    changeFilters({
      search: null,
      status: null,
      programId: null,
      courseId: null,
    });
  const setPageNumber = (value: number) =>
    changeFilters({ page: String(value) }, false);
  const setPageSize = (value: number) =>
    changeFilters({ pageSize: String(value) });
  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    placementStatus !== "All" ||
    programId !== undefined ||
    courseId !== undefined;
  // Summary counts describe the whole Hope dataset, so they only match an unnarrowed list.
  const showTabCounts =
    summary !== undefined &&
    !searchTerm.trim() &&
    programId === undefined &&
    courseId === undefined;
  const placementTabs: { value: string; label: string; count?: number }[] = [
    {
      value: "All",
      label: tr("hopeRep:allPlacement"),
      count: showTabCounts ? summary.totalStudentsImported : undefined,
    },
    {
      value: "Placed",
      label: tr("hopeRep:placedOption"),
      count: showTabCounts ? summary.assignedStudentsCount : undefined,
    },
    {
      value: "Unassigned",
      label: tr("hopeRep:awaitingOption"),
      count: showTabCounts ? summary.unassignedStudentsCount : undefined,
    },
    { value: "Moved", label: tr("hopeRep:movedOption") },
  ];

  const [exporting, setExporting] = useState(false);
  async function exportStudents() {
    if (exporting) return;
    // The server refuses (409) rather than truncating; say so before downloading anything.
    if ((studentsData?.totalCount ?? 0) > STUDENT_EXPORT_LIMIT) {
      toast.error(
        tr("hopeRep:exportTooLarge", { limit: STUDENT_EXPORT_LIMIT }),
      );
      return;
    }
    setExporting(true);
    try {
      // Same filters as the list on screen; the server returns every matching student.
      const blob = await hopeSchoolApi.exportStudents({
        searchTerm: debouncedSearchTerm.trim() || undefined,
        placementStatus:
          placementStatus === "All" ? undefined : placementStatus,
        programId,
        courseId,
        language: getLanguage(),
      });
      downloadBlob(blob, "hope_school_students.xlsx");
      toast.success(tr("hopeRep:exportDone"));
    } catch (cause) {
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setExporting(false);
    }
  }

  const totalCount = studentsData?.totalCount ?? 0;
  const totalPages = studentsData?.totalPages ?? 1;
  // A copied URL or a shrinking result set can leave the page past the end.
  const lastPage = studentsData ? Math.max(1, studentsData.totalPages) : null;
  useEffect(() => {
    if (lastPage === null || pageNumber <= lastPage) return;
    setSearchParams(
      (current) =>
        updateHopeFilters(current, { page: String(lastPage) }, false),
      { replace: true, preventScrollReset: true },
    );
  }, [lastPage, pageNumber, setSearchParams]);

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
          <Link
            to="/hope-school-rep"
            className="hover:text-brand-700 transition-colors"
          >
            {tr("hopeRep:overview")}
          </Link>
          <span>/</span>
          <span className="text-brand-700">{tr("hopeRep:tracking")}</span>
        </div>
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {tr("hopeRep:trackingTitle")}
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-ink-muted">
              {tr("hopeRep:trackingIntro")}
            </p>
          </div>
          {/* One row of actions on wide screens; the primary action sits last. */}
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:flex-nowrap">
            <button
              type="button"
              onClick={() => void exportStudents()}
              disabled={exporting || totalCount === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download size={15} className="text-brand-600" />
              {exporting
                ? tr("hopeRep:exporting")
                : tr("hopeRep:exportStudents")}
            </button>
            <Link
              to="/hope-school-rep/classes"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <GraduationCap size={15} className="text-brand-600" />
              {tr("hopeRep:viewHopeClasses")}
            </Link>
            {/* Submitting a list is the main action of this workspace. */}
            <Link
              to="/hope-school-rep/import"
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-brand-800"
            >
              <FileSpreadsheet size={15} />
              {tr("hopeRep:importStudents")}
            </Link>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="rounded-xl border border-line bg-white p-4 shadow-2xs space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          {/* Search input */}
          <div className="relative flex-1 min-w-[240px]">
            <label htmlFor={searchInputId} className="sr-only">
              {tr("hopeRep:searchStudents")}
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchInputId}
              type="text"
              placeholder={tr("hopeRep:searchStudentsPlaceholder")}
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-8 text-xs font-medium text-ink placeholder:text-ink-subtle shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-subtle hover:bg-slate-200 hover:text-ink transition-colors"
                aria-label={tr("hopeRep:clearSearch")}
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Program Filter */}
          <div className="relative w-full sm:w-52">
            <label htmlFor={programFilterId} className="sr-only">
              {tr("hopeRep:filterProgram")}
            </label>
            <select
              id={programFilterId}
              value={programId ?? ""}
              disabled={
                enrollmentFiltersDisabled || lookupLoading || lookupError
              }
              onChange={(e) => handleProgramChange(e.target.value)}
              aria-label={tr("hopeRep:filterProgram")}
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
            >
              <option value="">{tr("hopeRep:allPrograms")}</option>
              {programId && !selectedProgram && (
                <option value={programId}>
                  {tr("hopeRep:programId", { id: programId })}
                </option>
              )}
              {programs.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {prog.status === "Completed"
                    ? `${prog.name} (${hopeProgramStatus(prog.status)})`
                    : prog.name}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
          </div>

          {/* Course Filter */}
          <div className="relative w-full sm:w-52">
            <label htmlFor={courseFilterId} className="sr-only">
              {tr("hopeRep:filterCourse")}
            </label>
            <select
              id={courseFilterId}
              value={courseId ?? ""}
              onChange={(e) => handleCourseChange(e.target.value)}
              disabled={
                enrollmentFiltersDisabled ||
                lookupLoading ||
                lookupError ||
                !programId ||
                availableCourses.length === 0
              }
              aria-label={tr("hopeRep:filterCourse")}
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100/50 disabled:text-ink-subtle cursor-pointer disabled:cursor-not-allowed"
            >
              <option value="">
                {programId
                  ? tr("hopeRep:allCourses")
                  : tr("hopeRep:selectProgramFirst")}
              </option>
              {availableCourses.map((c) => (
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

          {/* Reset Filters Button */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 text-xs font-semibold text-rose-700 shadow-2xs transition-all hover:border-rose-300 hover:bg-rose-100 hover:text-rose-800 active:scale-95 shrink-0"
              title={tr("hopeRep:clearActiveFilters")}
            >
              <RotateCcw size={13} className="shrink-0" />
              <span>{tr("hopeRep:reset")}</span>
            </button>
          )}
        </div>

        {lookupLoading && (
          <p role="status" className="text-xs text-ink-muted">
            {tr("hopeRep:lookupLoading")}
          </p>
        )}
        {lookupError && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs"
          >
            <span>{tr("hopeRep:lookupFailed")}</span>
            <button
              type="button"
              className="font-semibold text-brand-700 underline"
              onClick={() => void refetchLookup()}
            >
              {tr("hopeRep:lookupRetry")}
            </button>
          </div>
        )}
        {enrollmentFiltersDisabled && (
          <p role="status" className="text-xs leading-relaxed text-ink-muted">
            {tr("hopeRep:unassignedFilterHelp")}
          </p>
        )}
        {courseId && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line-light pt-2 text-xs text-ink-muted">
            <span>{tr("hopeRep:activeCourseFilter")}</span>
            <span className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 font-semibold text-brand-800">
              <span className="break-words">
                {selectedCourseName ?? tr("hopeRep:courseId", { id: courseId })}
              </span>
              <button
                type="button"
                aria-label={tr("hopeRep:removeCourseFilter")}
                onClick={() => changeFilters({ courseId: null })}
              >
                <X size={13} />
              </button>
            </span>
          </div>
        )}
      </div>

      {/* Placement tabs replace the old status dropdown: one click, and the counts show
          where attention is needed. Counts come from the summary, so they are shown only
          while no search or program filter narrows the list. */}
      <div className="-mb-2 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div
          role="group"
          aria-label={tr("hopeRep:filterPlacement")}
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1"
        >
          {placementTabs.map((tab) => {
            const active = placementStatus === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                aria-pressed={active}
                onClick={() => handlePlacementChange(tab.value)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                  active
                    ? "bg-brand-700 text-white shadow-2xs"
                    : "border border-line bg-white text-ink-muted hover:border-slate-300 hover:text-ink"
                }`}
              >
                {tab.label}
                {tab.count !== undefined && (
                  <span
                    className={`rounded-full px-1.5 text-[10px] tabular-nums ${
                      active
                        ? "bg-white/20 text-white"
                        : tab.value === "Unassigned" && tab.count > 0
                          ? "bg-amber-100 text-amber-800"
                          : "bg-slate-100 text-ink-muted"
                    }`}
                  >
                    {formatNumber(tab.count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {!isLoading && !error && (
          <p
            role="status"
            className="shrink-0 text-xs font-semibold text-ink-muted"
          >
            {tr("hopeRep:studentsFound", { count: totalCount })}
          </p>
        )}
      </div>

      {/* Main Table Card */}
      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
        {isLoading && (
          <div className="py-12">
            <LoadingState label={tr("hopeRep:loadingStudents")} />
          </div>
        )}

        {error && !isLoading && (
          <div className="py-12">
            <ErrorState
              error={normalizeApiError(error)}
              onRetry={() => refetch()}
            />
          </div>
        )}

        {!isLoading && !error && totalCount === 0 && (
          <div className="py-12">
            <EmptyState
              title={
                hasActiveFilters
                  ? tr("hopeRep:noMatchingStudents")
                  : tr("hopeRep:noStudents")
              }
              description={
                hasActiveFilters
                  ? tr("hopeRep:adjustFilters")
                  : tr("hopeRep:noStudentsHelp")
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
                  >
                    <RotateCcw size={13} className="text-ink-muted" />
                    <span>{tr("hopeRep:resetFilters")}</span>
                  </button>
                ) : (
                  <Link
                    to="/hope-school-rep/import"
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-brand-800"
                  >
                    <FileSpreadsheet size={15} />
                    {tr("hopeRep:importStudents")}
                  </Link>
                )
              }
            />
          </div>
        )}

        {!isLoading &&
          !error &&
          studentsData?.items &&
          studentsData.items.length > 0 && (
            // `relative` keeps absolutely positioned content (sr-only labels) inside the
            // scroll box, so the wide table never widens the page on phones.
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] table-fixed text-left text-sm">
                <colgroup>
                  <col className="w-[34%]" />
                  <col className="w-[38%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead className="border-b border-line bg-slate-50/75 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle">
                  <tr>
                    <th scope="col" className="px-5 py-3">
                      {tr("hopeRep:student")}
                    </th>
                    <th scope="col" className="px-5 py-3">
                      {tr("hopeRep:currentClasses")}
                    </th>
                    <th scope="col" className="px-5 py-3">
                      {tr("hopeRep:importBatch")}
                    </th>
                    <th scope="col" className="px-5 py-3">
                      <span className="sr-only">
                        {tr("hopeRep:viewDetails")}
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {studentsData.items.map((student) => {
                    const hasPlacements =
                      student.placements && student.placements.length > 0;

                    return (
                      <tr
                        key={student.studentId}
                        className="transition-colors hover:bg-slate-50/60"
                      >
                        {/* Student: name and account status together, contact underneath. */}
                        <td className="px-5 py-4">
                          <div className="flex min-w-0 items-start gap-3">
                            <StudentAvatar name={student.fullName} />
                            <div className="min-w-0">
                              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedStudentId(student.studentId)
                                  }
                                  className="max-w-full truncate text-left font-semibold text-ink underline-offset-2 hover:text-brand-700 hover:underline"
                                  title={tr("hopeRep:openStudentDetail", {
                                    name: student.fullName,
                                  })}
                                >
                                  {student.fullName}
                                </button>
                                <Badge
                                  tone={statusTone(student.accountStatus)}
                                  className="shrink-0"
                                >
                                  {hopeAccountStatus(student.accountStatus)}
                                </Badge>
                              </div>
                              <div
                                className="mt-0.5 truncate text-xs text-ink-muted"
                                title={student.email}
                              >
                                {student.email}
                              </div>
                              {student.phone && (
                                <div className="truncate text-xs text-ink-subtle">
                                  {student.phone}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Current classes: class name with its course and program underneath,
                            so the two facts about one enrollment stay on one line pair. */}
                        <td className="px-5 py-4 max-w-[380px]">
                          {hasPlacements ? (
                            <ul className="space-y-2">
                              {student.placements
                                .slice(0, PLACEMENT_PREVIEW_LIMIT)
                                .map((p) => (
                                  <li
                                    key={p.classId}
                                    className="min-w-0 text-xs"
                                    title={tr("hopeRep:enrollmentTooltip", {
                                      name: p.className,
                                      date: formatDate(p.enrolledAt),
                                    })}
                                  >
                                    <span className="flex min-w-0 items-center gap-1.5 font-semibold text-ink">
                                      <CheckCircle2
                                        size={13}
                                        className="shrink-0 text-emerald-600"
                                      />
                                      {/* The class opens its read-only workspace. */}
                                      <Link
                                        to={`/hope-school-rep/classes/${p.classId}`}
                                        className="truncate hover:text-brand-700 hover:underline"
                                      >
                                        {p.className}
                                      </Link>
                                    </span>
                                    <span className="block truncate pl-[19px] text-ink-muted">
                                      {p.courseName} · {p.programName}
                                    </span>
                                  </li>
                                ))}
                              {student.placements.length >
                                PLACEMENT_PREVIEW_LIMIT && (
                                <li>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedStudentId(student.studentId)
                                    }
                                    className="pl-[19px] text-xs font-semibold text-brand-700 hover:underline"
                                  >
                                    {tr("hopeRep:moreClasses", {
                                      count:
                                        student.placements.length -
                                        PLACEMENT_PREVIEW_LIMIT,
                                    })}
                                  </button>
                                </li>
                              )}
                            </ul>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700">
                              <Clock size={12} className="shrink-0" />
                              {tr("hopeRep:noCurrentClass")}
                            </span>
                          )}
                        </td>

                        {/* Batch Info */}
                        <td className="px-5 py-4">
                          {student.importBatchId ? (
                            <Link
                              to={`/hope-school-rep/import/history/${student.importBatchId}`}
                              className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800 hover:underline text-xs"
                            >
                              <span>
                                {tr("hopeRep:batchId", {
                                  id: student.importBatchId,
                                })}
                              </span>
                              <ExternalLink size={12} />
                            </Link>
                          ) : (
                            <span className="text-xs text-ink-subtle">—</span>
                          )}
                          <div className="mt-0.5 text-xs text-ink-subtle">
                            {student.importedAt
                              ? formatDate(student.importedAt)
                              : "—"}
                          </div>
                        </td>

                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedStudentId(student.studentId)
                            }
                            aria-label={tr("hopeRep:openStudentDetail", {
                              name: student.fullName,
                            })}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-muted transition-colors hover:border-brand-200 hover:text-brand-700"
                          >
                            {tr("hopeRep:viewDetails")}
                            <ChevronRight size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        {!isLoading && !error && totalCount > 0 && (
          <Pagination
            page={pageNumber}
            totalPages={totalPages}
            totalCount={totalCount}
            pageSize={pageSize}
            onChange={setPageNumber}
            onPageSizeChange={setPageSize}
          />
        )}
      </div>

      <StudentDetailModal
        studentId={selectedStudentId}
        onClose={() => setSelectedStudentId(null)}
      />
    </div>
  );
}
