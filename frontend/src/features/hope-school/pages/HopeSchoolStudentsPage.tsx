import { readHopeStudentFilters, updateHopeFilters } from "../filterState";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import { hopeAccountStatus, hopeProgramStatus } from "../display";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { toast } from "@/shared/utils/toast";
import { useEffect, useId, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  CheckCircle2,
  Clock,
  BookOpen,
  FileSpreadsheet,
  X,
  ExternalLink,
  ChevronDown,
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
    placementFilterId = useId(),
    programFilterId = useId(),
    courseFilterId = useId();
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

  const [exporting, setExporting] = useState(false);
  async function exportStudents() {
    if (exporting) return;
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
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "hope_school_students.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {tr("hopeRep:trackingTitle")}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {tr("hopeRep:trackingIntro")}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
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
              to="/hope-school-rep/import"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <FileSpreadsheet size={15} className="text-emerald-600" />
              {tr("hopeRep:importStudents")}
            </Link>
            <Link
              to="/hope-school-rep/programs"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <BookOpen size={15} className="text-brand-600" />
              {tr("hopeRep:viewPrograms")}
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

          {/* Placement Status Filter */}
          <div className="relative w-full sm:w-52">
            <label htmlFor={placementFilterId} className="sr-only">
              {tr("hopeRep:filterPlacement")}
            </label>
            <select
              id={placementFilterId}
              value={placementStatus}
              onChange={(e) => handlePlacementChange(e.target.value)}
              aria-label={tr("hopeRep:filterPlacement")}
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
            >
              <option value="All">{tr("hopeRep:allPlacement")}</option>
              <option value="Placed">{tr("hopeRep:placedOption")}</option>
              <option value="Unassigned">{tr("hopeRep:awaitingOption")}</option>
              <option value="Moved">{tr("hopeRep:movedOption")}</option>
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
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
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-slate-50/75 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                  <tr>
                    <th scope="col" className="px-5 py-3.5">
                      {tr("hopeRep:student")}
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      {tr("hopeRep:accountStatus")}
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      {tr("hopeRep:placementStatus")}
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      {tr("hopeRep:programCourse")}
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      {tr("hopeRep:importBatch")}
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
                        {/* Student Name & Contact */}
                        <td className="px-5 py-4 max-w-[220px]">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedStudentId(student.studentId)
                            }
                            className="block max-w-full truncate text-left font-semibold text-ink underline-offset-2 hover:text-brand-700 hover:underline"
                            title={tr("hopeRep:openStudentDetail", {
                              name: student.fullName,
                            })}
                          >
                            {student.fullName}
                          </button>
                          <div
                            className="text-xs text-ink-muted truncate"
                            title={student.email}
                          >
                            {student.email}
                          </div>
                          {student.phone && (
                            <div
                              className="mt-0.5 text-xs text-ink-subtle truncate"
                              title={student.phone}
                            >
                              {student.phone}
                            </div>
                          )}
                        </td>

                        {/* Account Status Badge */}
                        <td className="px-5 py-4 shrink-0">
                          <Badge tone={statusTone(student.accountStatus)}>
                            {hopeAccountStatus(student.accountStatus)}
                          </Badge>
                        </td>

                        {/* Placement Status */}
                        <td className="px-5 py-4 max-w-[220px]">
                          {hasPlacements ? (
                            <div className="flex flex-wrap gap-1.5 max-w-full">
                              {student.placements.map((p) => (
                                <span
                                  key={p.classId}
                                  className="inline-flex max-w-[190px] items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 border border-emerald-200"
                                  title={tr("hopeRep:enrollmentTooltip", {
                                    name: p.className,
                                    date: formatDate(p.enrolledAt),
                                  })}
                                >
                                  <CheckCircle2
                                    size={12}
                                    className="shrink-0"
                                  />
                                  <span className="truncate">
                                    {p.className}
                                  </span>
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 border border-amber-200">
                              <Clock size={12} className="shrink-0" />
                              {tr("hopeRep:awaitingOption")}
                            </span>
                          )}
                        </td>

                        {/* Program & Course */}
                        <td className="px-5 py-4 max-w-[240px]">
                          {hasPlacements ? (
                            <div className="space-y-1.5 max-w-full">
                              {student.placements.map((p) => (
                                <div
                                  key={p.classId}
                                  className="text-xs truncate"
                                  title={`${p.courseName} · ${p.programName}`}
                                >
                                  <span className="font-semibold text-ink">
                                    {p.courseName}
                                  </span>
                                  <span className="text-ink-subtle">
                                    {" "}
                                    · {p.programName}
                                  </span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-ink-subtle italic">
                              {tr("hopeRep:noCourseEnrollment")}
                            </span>
                          )}
                        </td>

                        {/* Batch Info */}
                        <td className="px-5 py-4">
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
                          <div className="mt-0.5 text-xs text-ink-subtle">
                            {formatDate(student.importedAt)}
                          </div>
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
