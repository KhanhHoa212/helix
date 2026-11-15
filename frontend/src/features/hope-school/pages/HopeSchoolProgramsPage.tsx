import { readHopeProgramFilters, updateHopeFilters } from "../filterState";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import {
  hopeAccountStatus,
  hopeProgramStatus,
  hopeClassStatus,
  hopeCourseLevel,
  hopeCoursePlacements,
} from "../display";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { useEffect, useState, useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import {
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Layers,
  Users,
  Search,
  ExternalLink,
  CheckCircle2,
  X,
  RotateCcw,
  ArrowUpDown,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { Badge, Button, Modal, statusTone } from "@/components/ui";
import {
  LoadingState,
  ErrorState,
  EmptyState,
} from "@/components/common/AsyncStates";
import Pagination from "@/components/common/Pagination";
import type {
  HopeSchoolProgram,
  HopeSchoolProgramClass,
  HopeSchoolProgramCourse,
} from "../types";

export function CourseStudentsModal({
  course,
  onClose,
  userId,
}: {
  course: HopeSchoolProgramCourse | null;
  onClose: () => void;
  userId?: number;
}) {
  useTranslation("hopeRep");
  const {
    data: studentsData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["hope-school", userId, "students", "course", course?.id],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getStudents(
        {
          courseId: course?.id,
          pageSize: 50,
        },
        signal,
      ),
    enabled: Boolean(course?.id),
  });

  if (!course) return null;

  const students = studentsData?.items ?? [];

  return (
    <Modal
      open={Boolean(course)}
      onClose={onClose}
      size="lg"
      title={tr("hopeRep:courseStudentsTitle", { name: course.name })}
      description={tr("hopeRep:courseModalIntro")}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <Link
            to={`/hope-school-rep/students?courseId=${course.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
            onClick={onClose}
          >
            <span>{tr("hopeRep:openTracking")}</span>
            <ExternalLink size={13} />
          </Link>
          <Button variant="outline" size="sm" onClick={onClose}>
            {tr("hopeRep:close")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Course quick metadata */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line bg-slate-50/70 p-3 text-xs">
          <span className="font-semibold text-ink">
            {tr("hopeRep:courseLevel")}
          </span>
          <Badge tone="info">{hopeCourseLevel(course.level)}</Badge>
          <span className="text-ink-subtle">·</span>
          <span className="font-semibold text-ink">
            {tr("hopeRep:classesLabel")}
          </span>
          <span className="text-ink-muted">
            {formatNumber(course.classCount ?? 0)}
          </span>
          <span className="text-ink-subtle">·</span>
          <span className="font-semibold text-ink">
            {tr("hopeRep:enrolledLabel")}
          </span>
          <span className="font-bold text-emerald-700">
            {formatNumber(course.enrolledStudents ?? 0)}
          </span>
        </div>

        {/* Content State */}
        {isLoading && (
          <div className="py-8">
            <LoadingState label={tr("hopeRep:loadingCourseStudents")} />
          </div>
        )}

        {error && !isLoading && (
          <div className="py-8">
            <ErrorState
              error={normalizeApiError(error)}
              onRetry={() => void refetch()}
            />
          </div>
        )}

        {!isLoading && !error && students.length === 0 && (
          <div className="py-8">
            <EmptyState
              title={tr("hopeRep:noEnrolled")}
              description={tr("hopeRep:noEnrolledHelp")}
            />
          </div>
        )}

        {!isLoading &&
          !error &&
          (studentsData?.totalCount ?? 0) > students.length && (
            <p
              role="status"
              className="rounded-lg border border-brand-100 bg-brand-50 p-3 text-xs leading-relaxed text-ink-muted"
            >
              {tr("hopeRep:modalLimit", {
                shown: students.length,
                total: studentsData?.totalCount ?? 0,
              })}
            </p>
          )}
        <p className="text-xs text-ink-muted">
          {tr("hopeRep:vietnamTimeNote")}
        </p>
        {!isLoading && !error && students.length > 0 && (
          <div className="max-h-96 overflow-auto rounded-lg border border-line">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="sticky top-0 border-b border-line bg-slate-50 font-semibold uppercase tracking-wider text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    {tr("hopeRep:student")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {tr("hopeRep:classesInCourse")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {tr("hopeRep:accountStatus")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((student) => {
                  const placements = hopeCoursePlacements(
                    student.placements,
                    course.id,
                  );

                  return (
                    <tr
                      key={student.studentId}
                      className="hover:bg-slate-50/50"
                    >
                      <td className="px-4 py-3 max-w-[200px]">
                        <div
                          className="font-semibold text-ink truncate"
                          title={student.fullName}
                        >
                          {student.fullName}
                        </div>
                        <div
                          className="text-ink-muted truncate"
                          title={student.email}
                        >
                          {student.email}
                        </div>
                        {student.phone && (
                          <div
                            className="text-ink-subtle truncate"
                            title={student.phone}
                          >
                            {student.phone}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 min-w-[180px]">
                        <div className="space-y-2">
                          {placements.length
                            ? placements.map((placement) => (
                                <div key={placement.classId}>
                                  <span className="inline-flex items-center gap-1 font-semibold text-ink">
                                    <CheckCircle2
                                      size={13}
                                      className="shrink-0 text-emerald-600"
                                    />
                                    <span className="break-words">
                                      {placement.className}
                                    </span>
                                  </span>
                                  <div className="text-xs text-ink-muted">
                                    {tr("hopeRep:enrolledOn", {
                                      date: formatDate(placement.enrolledAt),
                                    })}
                                  </div>
                                </div>
                              ))
                            : "—"}
                        </div>
                      </td>
                      <td className="px-4 py-3 shrink-0">
                        <Badge tone={statusTone(student.accountStatus)}>
                          {hopeAccountStatus(student.accountStatus)}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Classes under a course: dates, seats left and how many Hope students each holds. */
function CourseClassList({ classes }: { classes: HopeSchoolProgramClass[] }) {
  if (classes.length === 0) {
    return (
      <p className="px-5 pb-3 pl-9 text-xs italic text-ink-subtle">
        {tr("hopeRep:noClassesInCourse")}
      </p>
    );
  }
  return (
    <ul className="space-y-1.5 px-5 pb-3 pl-9">
      {classes.map((cls) => {
        const free = Math.max(0, cls.capacity - cls.activeEnrollments);
        return (
          <li
            key={cls.id}
            className="flex flex-col gap-1 rounded-lg border border-line-light bg-slate-50/60 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="truncate font-semibold text-ink"
                title={cls.name}
              >
                {cls.name}
              </span>
              <Badge tone={statusTone(cls.status)} className="shrink-0">
                {hopeClassStatus(cls.status)}
              </Badge>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3 text-ink-muted">
              <span className="inline-flex items-center gap-1">
                <Calendar size={12} className="text-ink-subtle" />
                {cls.startDate
                  ? formatDate(cls.startDate)
                  : tr("hopeRep:tbd")}{" "}
                – {cls.endDate ? formatDate(cls.endDate) : tr("hopeRep:tbd")}
              </span>
              <span className={free === 0 ? "font-semibold text-rose-700" : ""}>
                {free === 0
                  ? tr("hopeRep:classFull", { capacity: cls.capacity })
                  : tr("hopeRep:classSeatsFree", {
                      free,
                      capacity: cls.capacity,
                    })}
              </span>
              <span className="font-semibold text-emerald-700">
                {tr("hopeRep:classHopeStudents", { count: cls.hopeStudents })}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ProgramCard({
  program,
  onSelectCourse,
}: {
  program: HopeSchoolProgram;
  onSelectCourse: (course: HopeSchoolProgramCourse) => void;
}) {
  useTranslation("hopeRep");
  // Small programs open by default so their courses and classes are visible at once.
  const [isExpanded, setIsExpanded] = useState(program.courses.length <= 3);

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
      {/* Program Header */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <h2
              className="min-w-0 truncate text-lg font-bold text-ink sm:text-xl"
              title={program.name}
            >
              {program.name}
            </h2>
            <Badge tone={statusTone(program.status)} className="shrink-0">
              {hopeProgramStatus(program.status)}
            </Badge>
          </div>

          {(program.startDate || program.endDate) && (
            <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-light bg-slate-50 px-2.5 py-1 text-xs font-medium text-ink-muted">
              <Calendar size={13} className="text-ink-subtle shrink-0" />
              <span>
                {program.startDate
                  ? formatDate(program.startDate)
                  : tr("hopeRep:tbd")}{" "}
                –{" "}
                {program.endDate
                  ? formatDate(program.endDate)
                  : tr("hopeRep:tbd")}
              </span>
            </div>
          )}
        </div>

        {/* Description */}
        {program.description ? (
          <p
            className="mt-1.5 text-sm text-ink-muted truncate"
            title={program.description}
          >
            {program.description}
          </p>
        ) : (
          <p className="mt-1.5 text-sm italic text-ink-subtle">
            {tr("hopeRep:noDescription")}
          </p>
        )}

        {program.hopeSchoolLink && (
          <a
            href={program.hopeSchoolLink}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
          >
            <ExternalLink size={12} />
            {tr("hopeRep:externalResource")}
          </a>
        )}

        {/* Concise Metrics Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-lg border border-line-light bg-slate-50 px-3 py-1.5 text-xs">
            <BookOpen size={14} className="text-brand-600" />
            <span className="text-ink-muted">{tr("hopeRep:coursesLabel")}</span>
            <strong className="font-bold text-ink">
              {formatNumber(program.courseCount ?? 0)}
            </strong>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-line-light bg-slate-50 px-3 py-1.5 text-xs">
            <Layers size={14} className="text-indigo-600" />
            <span className="text-ink-muted">{tr("hopeRep:classesLabel")}</span>
            <strong className="font-bold text-ink">
              {formatNumber(program.classCount ?? 0)}
            </strong>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/80 px-3 py-1.5 text-xs">
            <Users size={14} className="text-emerald-700" />
            <span className="text-emerald-800">
              {tr("hopeRep:hopeStudentsLabel")}
            </span>
            <strong className="font-bold text-emerald-800">
              {formatNumber(program.hopeSchoolStudentsEnrolled ?? 0)}
            </strong>
          </div>
        </div>
      </div>

      {/* Courses Section Header */}
      {program.courses.length > 0 ? (
        <div className="border-t border-line bg-slate-50/50">
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="flex w-full items-center justify-between px-5 py-3 text-left text-xs font-semibold text-ink transition-colors hover:bg-slate-100/75 group"
            aria-expanded={isExpanded}
          >
            <span className="flex items-center gap-2">
              <GraduationCap size={15} className="text-brand-700" />
              <span>
                {isExpanded
                  ? tr("hopeRep:coursesExpanded", {
                      count: program.courses.length,
                    })
                  : tr("hopeRep:coursesCollapsed", {
                      count: program.courses.length,
                    })}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-700 group-hover:text-brand-800">
              <span>
                {isExpanded
                  ? tr("hopeRep:hideCourses")
                  : tr("hopeRep:showCourses")}
              </span>
              {isExpanded ? (
                <ChevronDown size={14} />
              ) : (
                <ChevronRight size={14} />
              )}
            </span>
          </button>

          {/* Courses List */}
          {isExpanded && (
            <div className="divide-y divide-line-light border-t border-line-light bg-white">
              {program.courses.map((course) => (
                <div key={course.id}>
                  <button
                    type="button"
                    onClick={() => onSelectCourse(course)}
                    className="group flex w-full max-w-full min-w-0 flex-col justify-between gap-3 overflow-hidden px-5 py-3 text-left transition-colors hover:bg-brand-50/30 sm:flex-row sm:items-center"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden">
                      <span
                        className="min-w-0 truncate text-sm font-semibold text-ink transition-colors group-hover:text-brand-700"
                        title={course.name}
                      >
                        {course.name}
                      </span>
                      <Badge tone="info" className="shrink-0">
                        {hopeCourseLevel(course.level)}
                      </Badge>
                    </div>
                    <div className="flex shrink-0 items-center gap-4 text-xs text-ink-muted sm:gap-5">
                      <span className="shrink-0">
                        <strong className="font-semibold text-ink">
                          {formatNumber(course.classCount ?? 0)}
                        </strong>{" "}
                        {tr("hopeRep:classesUnit", {
                          count: course.classCount,
                        })}
                      </span>
                      <span
                        title={tr("hopeRep:enrolledCountHelp")}
                        className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border border-emerald-200/60 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 transition-colors group-hover:bg-emerald-100/70"
                      >
                        <Users size={12} className="shrink-0" />
                        <span>
                          {tr("hopeRep:enrolledCount", {
                            count: course.enrolledStudents,
                          })}
                        </span>
                        <ExternalLink
                          size={11}
                          className="shrink-0 opacity-70 group-hover:opacity-100"
                        />
                      </span>
                    </div>
                  </button>
                  <CourseClassList classes={course.classes ?? []} />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="border-t border-line bg-slate-50/40 px-5 py-2.5 text-xs italic text-ink-subtle">
          {tr("hopeRep:noCourses")}
        </div>
      )}
    </div>
  );
}

export default function HopeSchoolProgramsPage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readHopeProgramFilters(searchParams);
  const searchTerm = filters.search;
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const statusFilter = filters.status;
  const enrollmentFilter = filters.enrollment;
  const sortBy = filters.sort;
  const pageNumber = filters.page;
  const pageSize = filters.pageSize;
  const changeFilters = (
    patch: Record<string, string | null>,
    resetPage = true,
  ) =>
    setSearchParams((current) => updateHopeFilters(current, patch, resetPage), {
      replace: true,
      preventScrollReset: true,
    });
  const setPageNumber = (page: number) =>
    changeFilters({ page: String(page) }, false);
  const setPageSize = (size: number) =>
    changeFilters({ pageSize: String(size) });
  const [selectedCourse, setSelectedCourse] =
    useState<HopeSchoolProgramCourse | null>(null);

  const searchInputId = useId();
  const statusFilterId = useId();
  const enrollmentFilterId = useId();
  const sortByFilterId = useId();

  // Summary counts for the top Bento KPI cards
  const { data: summary, isLoading: isSummaryLoading } = useQuery({
    queryKey: ["hope-school", user?.id, "summary"],
    queryFn: ({ signal }) => hopeSchoolApi.getSummary(signal),
    staleTime: 60 * 1000,
  });

  const hasEnrolledStudentsParam =
    enrollmentFilter === "with-students"
      ? true
      : enrollmentFilter === "without-students"
        ? false
        : undefined;

  const backendSortBy =
    sortBy === "most-students"
      ? "students-desc"
      : sortBy === "most-classes"
        ? "classes-desc"
        : sortBy;

  // Paginated programs query with server filters and sorting
  const {
    data: programsData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: [
      "hope-school",
      user?.id,
      "programs",
      debouncedSearchTerm,
      statusFilter,
      hasEnrolledStudentsParam,
      backendSortBy,
      pageNumber,
      pageSize,
    ],
    queryFn: ({ signal }) =>
      hopeSchoolApi.getPrograms(
        {
          searchTerm: debouncedSearchTerm.trim() || undefined,
          status: statusFilter === "All" ? undefined : statusFilter,
          hasEnrolledStudents: hasEnrolledStudentsParam,
          sortBy: backendSortBy,
          pageNumber,
          pageSize,
        },
        signal,
      ),
  });

  const handleSearchChange = (value: string) =>
    changeFilters({ search: value });
  const handleStatusChange = (value: string) =>
    changeFilters({ status: value === "All" ? null : value });
  const handleEnrollmentFilterChange = (value: string) =>
    changeFilters({ enrollment: value === "all" ? null : value });
  const handleSortChange = (value: string) =>
    changeFilters({ sort: value === "start-date" ? null : value });
  const handleClearFilters = () =>
    changeFilters({ search: null, status: null, enrollment: null, sort: null });

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    statusFilter !== "All" ||
    enrollmentFilter !== "all" ||
    sortBy !== "start-date";

  const programs = programsData?.items ?? [];
  const totalCount = programsData?.totalCount ?? 0;
  const totalPages = programsData?.totalPages ?? 1;
  // A copied URL or a shrinking result set can leave the page past the end.
  const lastPage = programsData ? Math.max(1, programsData.totalPages) : null;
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
          <span className="text-brand-700">{tr("hopeRep:programs")}</span>
        </div>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {tr("hopeRep:catalogTitle")}
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              {tr("hopeRep:catalogIntro")}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/hope-school-rep/students"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-semibold text-ink shadow-xs transition-colors hover:bg-slate-50 hover:text-brand-700"
            >
              <Users size={16} className="text-emerald-600" />
              <span>{tr("hopeRep:trackPlacements")}</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Focused Academic KPI Cards (Bento Style) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {/* Card 1: Enrolled Hope Students */}
        <div className="rounded-xl border border-line bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {tr("hopeRep:enrolledHope")}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Users size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isSummaryLoading || !summary
                ? "—"
                : formatNumber(summary.assignedStudentsCount)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {tr("hopeRep:enrolledHopeHelp")}
            </p>
          </div>
        </div>

        {/* Card 2: Academic Programs */}
        <div className="rounded-xl border border-line bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {tr("hopeRep:academicPrograms")}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <GraduationCap size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isLoading ? "—" : formatNumber(totalCount)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {tr("hopeRep:programCountHelp")}
            </p>
          </div>
        </div>

        {/* Card 3: Total Classes */}
        <div className="rounded-xl border border-line bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              {tr("hopeRep:totalClasses")}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Layers size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isSummaryLoading || !summary
                ? "—"
                : formatNumber(summary.totalClassesCount ?? 0)}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              {tr("hopeRep:classCountHelp")}
            </p>
          </div>
        </div>
      </div>

      {/* Modern Filter Toolbar */}
      <div className="rounded-xl border border-line bg-white p-4 shadow-2xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Search input with clear button */}
          <div className="relative flex-1 max-w-md">
            <label htmlFor={searchInputId} className="sr-only">
              {tr("hopeRep:searchPrograms")}
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchInputId}
              type="text"
              placeholder={tr("hopeRep:searchProgramsPlaceholder")}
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

          {/* Filter Dropdowns and Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <label htmlFor={statusFilterId} className="sr-only">
                {tr("hopeRep:filterStatus")}
              </label>
              <select
                id={statusFilterId}
                value={statusFilter}
                onChange={(e) => handleStatusChange(e.target.value)}
                aria-label={tr("hopeRep:filterProgramStatus")}
                className="h-10 max-w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="All">{tr("hopeRep:activePrograms")}</option>
                <option value="Completed">
                  {tr("hopeRep:completedPrograms")}
                </option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>

            <div className="relative">
              <label htmlFor={enrollmentFilterId} className="sr-only">
                {tr("hopeRep:filterEnrollment")}
              </label>
              <select
                id={enrollmentFilterId}
                value={enrollmentFilter}
                onChange={(e) => handleEnrollmentFilterChange(e.target.value)}
                aria-label={tr("hopeRep:filterEnrollment")}
                className="h-10 max-w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="all">{tr("hopeRep:allEnrollment")}</option>
                <option value="with-students">
                  {tr("hopeRep:withStudents")}
                </option>
                <option value="without-students">
                  {tr("hopeRep:withoutStudents")}
                </option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>

            {/* Sort by Dropdown */}
            <div className="relative">
              <label htmlFor={sortByFilterId} className="sr-only">
                {tr("hopeRep:sortPrograms")}
              </label>
              <select
                id={sortByFilterId}
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                aria-label={tr("hopeRep:sortProgramsBy")}
                className="h-10 max-w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="most-students">
                  {tr("hopeRep:sortStudents")}
                </option>
                <option value="most-classes">
                  {tr("hopeRep:sortClasses")}
                </option>
                <option value="start-date">{tr("hopeRep:sortDate")}</option>
                <option value="name-asc">{tr("hopeRep:sortAZ")}</option>
                <option value="name-desc">{tr("hopeRep:sortZA")}</option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/80 px-3.5 text-xs font-semibold text-rose-700 shadow-2xs transition-all hover:border-rose-300 hover:bg-rose-100 hover:text-rose-800 active:scale-95 shrink-0"
                title={tr("hopeRep:resetFilters")}
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>{tr("hopeRep:reset")}</span>
              </button>
            )}
          </div>
        </div>

        {/* Results summary bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line-light pt-3 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">
              {isLoading
                ? tr("hopeRep:loadingPrograms")
                : tr("hopeRep:programsFound", { count: totalCount })}
            </span>
            <span className="text-ink-subtle">·</span>
            <span className="inline-flex items-center gap-1 text-ink-subtle">
              <ArrowUpDown size={12} />
              <span>
                {sortBy === "most-students"
                  ? tr("hopeRep:sortStudentsSummary")
                  : sortBy === "most-classes"
                    ? tr("hopeRep:sortClassesSummary")
                    : sortBy === "start-date"
                      ? tr("hopeRep:sortDateSummary")
                      : sortBy === "name-desc"
                        ? tr("hopeRep:sortZASummary")
                        : tr("hopeRep:sortAZSummary")}
              </span>
            </span>
            {hasActiveFilters && (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                {tr("hopeRep:filtered")}
              </span>
            )}
          </div>
          <span className="text-ink-subtle">
            {tr("hopeRep:page", {
              page: pageNumber,
              total: Math.max(1, totalPages),
            })}
          </span>
        </div>
      </div>

      {/* Content Area */}
      {isLoading && (
        <div className="py-12">
          <LoadingState label={tr("hopeRep:loadingCatalog")} />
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
                ? tr("hopeRep:noMatchingPrograms")
                : tr("hopeRep:noPrograms")
            }
            description={
              hasActiveFilters
                ? tr("hopeRep:adjustFilters")
                : tr("hopeRep:noProgramsHelp")
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300 active:scale-95"
                >
                  <RotateCcw size={13} className="text-ink-muted" />
                  <span>{tr("hopeRep:resetFilters")}</span>
                </button>
              ) : undefined
            }
          />
        </div>
      )}

      {!isLoading && !error && programs.length > 0 && (
        <div className="grid gap-5">
          {programs.map((program) => (
            <ProgramCard
              key={program.id}
              program={program}
              onSelectCourse={setSelectedCourse}
            />
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      {!isLoading && !error && totalCount > 0 && (
        <div className="overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <Pagination
            page={pageNumber}
            totalPages={totalPages}
            totalCount={totalCount}
            pageSize={pageSize}
            onChange={setPageNumber}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* Course Enrolled Students Modal */}
      <CourseStudentsModal
        course={selectedCourse}
        onClose={() => setSelectedCourse(null)}
        userId={user?.id}
      />
    </div>
  );
}
