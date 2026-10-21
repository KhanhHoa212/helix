import { useState, useId } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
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
import type { HopeSchoolProgram, HopeSchoolProgramCourse } from "../types";

function CourseStudentsModal({
  course,
  onClose,
  userId,
}: {
  course: HopeSchoolProgramCourse | null;
  onClose: () => void;
  userId?: number;
}) {
  const {
    data: studentsData,
    isLoading,
    error,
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
      title={`Enrolled Students — ${course.name}`}
      description="Students imported through Hope School who are actively enrolled in classes for this course."
      footer={
        <div className="flex w-full items-center justify-between">
          <Link
            to={`/hope-school-rep/students?courseId=${course.id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:text-brand-800 hover:underline"
            onClick={onClose}
          >
            <span>Open in full student tracking</span>
            <ExternalLink size={13} />
          </Link>
          <Button variant="outline" size="sm" onClick={onClose}>
            Close
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Course quick metadata */}
        <div className="flex flex-wrap items-center gap-2.5 rounded-lg border border-line bg-slate-50/70 p-3 text-xs">
          <span className="font-semibold text-ink">Course Level:</span>
          <Badge tone="info">{course.level}</Badge>
          <span className="text-ink-subtle">·</span>
          <span className="font-semibold text-ink">Classes:</span>
          <span className="text-ink-muted">{course.classCount}</span>
          <span className="text-ink-subtle">·</span>
          <span className="font-semibold text-ink">Enrolled Students:</span>
          <span className="font-bold text-emerald-700">
            {course.enrolledStudents}
          </span>
        </div>

        {/* Content State */}
        {isLoading && (
          <div className="py-8">
            <LoadingState label="Loading course students..." />
          </div>
        )}

        {error && !isLoading && (
          <div className="py-8">
            <ErrorState
              error={{
                message:
                  "Could not load students for this course. Please try again.",
              }}
            />
          </div>
        )}

        {!isLoading && !error && students.length === 0 && (
          <div className="py-8">
            <EmptyState
              title="No students enrolled yet"
              description="No Hope School students have been placed into classes for this course."
            />
          </div>
        )}

        {!isLoading && !error && students.length > 0 && (
          <div className="max-h-96 overflow-y-auto rounded-lg border border-line">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-line bg-slate-50 font-semibold uppercase tracking-wider text-ink-subtle">
                <tr>
                  <th scope="col" className="px-4 py-2.5">
                    Student
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Class
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    Enrolled Date
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {students.map((student) => {
                  const placement =
                    student.placements?.find((p) => p.courseId === course.id) ??
                    student.placements?.[0];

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
                      <td className="px-4 py-3 max-w-[160px]">
                        <span
                          className="inline-flex max-w-full items-center gap-1 font-semibold text-ink truncate"
                          title={placement?.className ?? "—"}
                        >
                          <CheckCircle2
                            size={13}
                            className="text-emerald-600 shrink-0"
                          />
                          <span className="truncate">
                            {placement?.className ?? "—"}
                          </span>
                        </span>
                      </td>
                      <td className="px-4 py-3 shrink-0">
                        <Badge tone={statusTone(student.accountStatus)}>
                          {student.accountStatus}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-ink-muted whitespace-nowrap">
                        {placement?.enrolledAt
                          ? new Date(placement.enrolledAt).toLocaleDateString()
                          : "—"}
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

function ProgramCard({
  program,
  onSelectCourse,
}: {
  program: HopeSchoolProgram;
  onSelectCourse: (course: HopeSchoolProgramCourse) => void;
}) {
  // Collapsed by default when user enters the page
  const [isExpanded, setIsExpanded] = useState(false);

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
              {program.status}
            </Badge>
          </div>

          {(program.startDate || program.endDate) && (
            <div className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line-light bg-slate-50 px-2.5 py-1 text-xs font-medium text-ink-muted">
              <Calendar size={13} className="text-ink-subtle shrink-0" />
              <span>
                {program.startDate
                  ? new Date(program.startDate).toLocaleDateString()
                  : "TBD"}{" "}
                –{" "}
                {program.endDate
                  ? new Date(program.endDate).toLocaleDateString()
                  : "TBD"}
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
            No description provided.
          </p>
        )}

        {/* Concise Metrics Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-lg border border-line-light bg-slate-50 px-3 py-1.5 text-xs">
            <BookOpen size={14} className="text-brand-600" />
            <span className="text-ink-muted">Courses:</span>
            <strong className="font-bold text-ink">
              {program.courseCount}
            </strong>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-line-light bg-slate-50 px-3 py-1.5 text-xs">
            <Layers size={14} className="text-indigo-600" />
            <span className="text-ink-muted">Classes:</span>
            <strong className="font-bold text-ink">{program.classCount}</strong>
          </div>

          <div className="inline-flex items-center gap-2 rounded-lg border border-emerald-200/70 bg-emerald-50/80 px-3 py-1.5 text-xs">
            <Users size={14} className="text-emerald-700" />
            <span className="text-emerald-800">Hope Students:</span>
            <strong className="font-bold text-emerald-800">
              {program.hopeSchoolStudentsEnrolled}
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
                  ? `Courses in this program (${program.courses.length})`
                  : `Show courses (${program.courses.length})`}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-brand-700 group-hover:text-brand-800">
              <span>{isExpanded ? "Hide courses" : "Show courses"}</span>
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
                <button
                  key={course.id}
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
                      {course.level}
                    </Badge>
                  </div>
                  <div className="flex shrink-0 items-center gap-4 text-xs text-ink-muted sm:gap-5">
                    <span className="shrink-0">
                      <strong className="font-semibold text-ink">
                        {course.classCount}
                      </strong>{" "}
                      {course.classCount === 1 ? "class" : "classes"}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-200/60 bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700 transition-colors group-hover:bg-emerald-100/70">
                      <Users size={12} className="shrink-0" />
                      <span>{course.enrolledStudents} enrolled</span>
                      <ExternalLink
                        size={11}
                        className="shrink-0 opacity-70 group-hover:opacity-100"
                      />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="border-t border-line bg-slate-50/40 px-5 py-2.5 text-xs italic text-ink-subtle">
          No courses assigned to this program yet.
        </div>
      )}
    </div>
  );
}

export default function HopeSchoolProgramsPage() {
  const { user } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 300);
  const [statusFilter, setStatusFilter] = useState<string>("All");
  const [enrollmentFilter, setEnrollmentFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("start-date");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(10);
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

  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    setPageNumber(1);
  };

  const handleStatusChange = (value: string) => {
    setStatusFilter(value);
    setPageNumber(1);
  };

  const handleEnrollmentFilterChange = (value: string) => {
    setEnrollmentFilter(value);
    setPageNumber(1);
  };

  const handleSortChange = (value: string) => {
    setSortBy(value);
    setPageNumber(1);
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setStatusFilter("All");
    setEnrollmentFilter("all");
    setSortBy("start-date");
    setPageNumber(1);
  };

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    statusFilter !== "All" ||
    enrollmentFilter !== "all" ||
    sortBy !== "start-date";

  const programs = programsData?.items ?? [];
  const totalCount = programsData?.totalCount ?? 0;
  const totalPages = programsData?.totalPages ?? 1;

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div>
        <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
          <Link
            to="/hope-school-rep"
            className="hover:text-brand-700 transition-colors"
          >
            Overview
          </Link>
          <span>/</span>
          <span className="text-brand-700">Programs</span>
        </div>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Programs & Course Catalog
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Browse academic programs, explore courses, and inspect student
              placement across educational tracks.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/hope-school-rep/students"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-semibold text-ink shadow-xs transition-colors hover:bg-slate-50 hover:text-brand-700"
            >
              <Users size={16} className="text-emerald-600" />
              <span>Track Placements</span>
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
              Enrolled Hope Students
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
              <Users size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isSummaryLoading || !summary
                ? "—"
                : summary.assignedStudentsCount}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Actively placed & studying in program classes
            </p>
          </div>
        </div>

        {/* Card 2: Academic Programs */}
        <div className="rounded-xl border border-line bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              Academic Programs
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
              <GraduationCap size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isLoading ? "—" : totalCount}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Educational tracks configured in catalog
            </p>
          </div>
        </div>

        {/* Card 3: Total Classes */}
        <div className="rounded-xl border border-line bg-white p-5 shadow-xs transition-all hover:border-slate-300 hover:shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
              Total Classes
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Layers size={18} />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-3xl font-black tracking-tight text-ink">
              {isSummaryLoading || !summary ? "—" : summary.totalClassesCount}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Active class cohorts across course curricula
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
              Search programs
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchInputId}
              type="text"
              placeholder="Search programs by name or description..."
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
              className="h-10 w-full rounded-xl border border-line bg-slate-50/70 pl-9 pr-8 text-xs font-medium text-ink placeholder:text-ink-subtle shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => handleSearchChange("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-ink-subtle hover:bg-slate-200 hover:text-ink transition-colors"
                aria-label="Clear search text"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Filter Dropdowns and Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <label htmlFor={statusFilterId} className="sr-only">
                Filter by status
              </label>
              <select
                id={statusFilterId}
                value={statusFilter}
                onChange={(e) => handleStatusChange(e.target.value)}
                aria-label="Filter by program status"
                className="h-10 appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="All">All Programs</option>
                <option value="Active">Active Programs</option>
                <option value="Draft">Draft Programs</option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>

            <div className="relative">
              <label htmlFor={enrollmentFilterId} className="sr-only">
                Filter by student placement
              </label>
              <select
                id={enrollmentFilterId}
                value={enrollmentFilter}
                onChange={(e) => handleEnrollmentFilterChange(e.target.value)}
                aria-label="Filter by student placement"
                className="h-10 appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="all">All Student Placements</option>
                <option value="with-students">With Enrolled Students</option>
                <option value="without-students">No Enrolled Students</option>
              </select>
              <ChevronDown
                size={14}
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>

            {/* Sort by Dropdown */}
            <div className="relative">
              <label htmlFor={sortByFilterId} className="sr-only">
                Sort programs
              </label>
              <select
                id={sortByFilterId}
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                aria-label="Sort programs by"
                className="h-10 appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
              >
                <option value="most-students">Sort: Most Hope Students</option>
                <option value="most-classes">Sort: Most Classes</option>
                <option value="start-date">Sort: Start Date (Newest)</option>
                <option value="name-asc">Sort: Name (A – Z)</option>
                <option value="name-desc">Sort: Name (Z – A)</option>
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
                title="Reset all filters"
              >
                <RotateCcw size={13} className="shrink-0" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Results summary bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-line-light pt-3 text-xs text-ink-muted">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">
              {isLoading
                ? "Loading programs..."
                : `${totalCount} ${totalCount === 1 ? "program" : "programs"} found`}
            </span>
            <span className="text-ink-subtle">·</span>
            <span className="inline-flex items-center gap-1 text-ink-subtle">
              <ArrowUpDown size={12} />
              <span>
                {sortBy === "most-students"
                  ? "Most students first"
                  : sortBy === "most-classes"
                    ? "Most classes first"
                    : sortBy === "start-date"
                      ? "Newest start date"
                      : sortBy === "name-desc"
                        ? "Name (Z-A)"
                        : "Name (A-Z)"}
              </span>
            </span>
            {hasActiveFilters && (
              <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold text-brand-700">
                Filtered
              </span>
            )}
          </div>
          <span className="text-ink-subtle">
            Page {pageNumber} of {Math.max(1, totalPages)}
          </span>
        </div>
      </div>

      {/* Content Area */}
      {isLoading && (
        <div className="py-12">
          <LoadingState label="Loading program catalog..." />
        </div>
      )}

      {error && !isLoading && (
        <div className="py-12">
          <ErrorState
            error={{
              message: "Could not load programs catalog. Please try again.",
            }}
            onRetry={() => refetch()}
          />
        </div>
      )}

      {!isLoading && !error && totalCount === 0 && (
        <div className="py-12">
          <EmptyState
            title={
              hasActiveFilters
                ? "No matching programs"
                : "No programs available"
            }
            description={
              hasActiveFilters
                ? "Try adjusting your search criteria or resetting filters."
                : "Active programs will appear here once configured by the coordinators."
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={handleClearFilters}
                  className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300 active:scale-95"
                >
                  <RotateCcw size={13} className="text-ink-muted" />
                  <span>Reset all filters</span>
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
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setPageNumber(1);
            }}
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
