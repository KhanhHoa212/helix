import { useState, useId, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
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

function parseCourseId(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export default function HopeSchoolStudentsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const courseParam = searchParams.get("courseId");
  const statusParam = searchParams.get("status");
  const [pageNumber, setPageNumber] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Local state initialized and synced with URL
  const [placementStatus, setPlacementStatus] = useState<string>(() => {
    return statusParam && ["Placed", "Unassigned"].includes(statusParam)
      ? statusParam
      : "All";
  });
  const [prevStatusParam, setPrevStatusParam] = useState(statusParam);
  if (statusParam !== prevStatusParam) {
    setPrevStatusParam(statusParam);
    setPlacementStatus(
      statusParam && ["Placed", "Unassigned"].includes(statusParam)
        ? statusParam
        : "All",
    );
    setPageNumber(1);
  }

  const [courseId, setCourseId] = useState<number | undefined>(() =>
    parseCourseId(courseParam),
  );
  const [prevCourseParam, setPrevCourseParam] = useState(courseParam);
  if (courseParam !== prevCourseParam) {
    setPrevCourseParam(courseParam);
    setCourseId(parseCourseId(courseParam));
    setPageNumber(1);
  }

  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearchTerm = useDebounce(searchTerm, 300);

  const [programId, setProgramId] = useState<number | undefined>(undefined);

  const searchInputId = useId();
  const placementFilterId = useId();
  const programFilterId = useId();
  const courseFilterId = useId();

  // Load programs & courses for filter dropdown via lightweight lookup endpoint.
  // Near-static reference data: cache 5 minutes to avoid refetch on tab switches.
  const { data: programs = [] } = useQuery({
    queryKey: ["hope-school", user?.id, "programs", "lookup"],
    queryFn: ({ signal }) => hopeSchoolApi.getProgramsLookup(signal),
    staleTime: 5 * 60 * 1000,
  });

  const selectedProgram = useMemo(
    () => programs.find((p) => p.id === programId),
    [programs, programId],
  );
  const availableCourses = selectedProgram?.courses ?? [];

  // Load students tracking query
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

  const handleSearchChange = (val: string) => {
    setSearchTerm(val);
    setPageNumber(1);
  };

  const handlePlacementChange = (val: string) => {
    setPlacementStatus(val);
    const next = new URLSearchParams(searchParams);
    if (val === "All") {
      next.delete("status");
    } else {
      next.set("status", val);
    }
    const query = next.toString();
    navigate(
      query
        ? `/hope-school-rep/students?${query}`
        : "/hope-school-rep/students",
      {
        replace: true,
        preventScrollReset: true,
      },
    );
    setPageNumber(1);
  };

  const handleProgramChange = (val: string) => {
    const nextProgramId = val ? Number(val) : undefined;
    setProgramId(nextProgramId);
    setCourseId(undefined);
    if (searchParams.has("courseId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("courseId");
      const query = next.toString();
      navigate(
        query
          ? `/hope-school-rep/students?${query}`
          : "/hope-school-rep/students",
        {
          replace: true,
          preventScrollReset: true,
        },
      );
    }
    setPageNumber(1);
  };

  const handleCourseChange = (val: string) => {
    const nextCourseId = parseCourseId(val || null);
    setCourseId(nextCourseId);
    const next = new URLSearchParams(searchParams);
    if (nextCourseId) {
      next.set("courseId", String(nextCourseId));
    } else {
      next.delete("courseId");
    }
    const query = next.toString();
    navigate(
      query
        ? `/hope-school-rep/students?${query}`
        : "/hope-school-rep/students",
      { replace: true, preventScrollReset: true },
    );
    setPageNumber(1);
  };

  const handleClearFilters = () => {
    setSearchTerm("");
    setPlacementStatus("All");
    setProgramId(undefined);
    setCourseId(undefined);
    navigate("/hope-school-rep/students", {
      replace: true,
      preventScrollReset: true,
    });
    setPageNumber(1);
  };

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    placementStatus !== "All" ||
    programId !== undefined ||
    courseId !== undefined;

  const totalCount = studentsData?.totalCount ?? 0;
  const totalPages = studentsData?.totalPages ?? 1;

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
          <span className="text-brand-700">Student Tracking</span>
        </div>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              Student Tracking & Placements
            </h1>
            <p className="mt-1 text-sm text-ink-muted">
              Monitor student enrollment and class placement status for all
              students imported through Hope School batches.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              to="/hope-school-rep/import"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <FileSpreadsheet size={15} className="text-emerald-600" />
              Import Students
            </Link>
            <Link
              to="/hope-school-rep/programs"
              className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
            >
              <BookOpen size={15} className="text-brand-600" />
              View Programs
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
              Search by student name or email
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-subtle"
            />
            <input
              id={searchInputId}
              type="text"
              placeholder="Search by student name or email..."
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

          {/* Placement Status Filter */}
          <div className="relative w-full sm:w-52">
            <label htmlFor={placementFilterId} className="sr-only">
              Filter by placement status
            </label>
            <select
              id={placementFilterId}
              value={placementStatus}
              onChange={(e) => handlePlacementChange(e.target.value)}
              aria-label="Filter by placement status"
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
            >
              <option value="All">All Placement Statuses</option>
              <option value="Placed">Placed in Class</option>
              <option value="Unassigned">Awaiting Placement</option>
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-muted"
            />
          </div>

          {/* Program Filter */}
          <div className="relative w-full sm:w-52">
            <label htmlFor={programFilterId} className="sr-only">
              Filter by program
            </label>
            <select
              id={programFilterId}
              value={programId ?? ""}
              onChange={(e) => handleProgramChange(e.target.value)}
              aria-label="Filter by program"
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
            >
              <option value="">All Programs</option>
              {programs.map((prog) => (
                <option key={prog.id} value={prog.id}>
                  {prog.name}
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
              Filter by course
            </label>
            <select
              id={courseFilterId}
              value={courseId ?? ""}
              onChange={(e) => handleCourseChange(e.target.value)}
              disabled={!programId || availableCourses.length === 0}
              aria-label="Filter by course"
              className="h-10 w-full appearance-none rounded-xl border border-line bg-slate-50/70 pl-3.5 pr-9 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-100/70 hover:border-slate-300 focus:border-brand-600 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100/50 disabled:text-ink-subtle cursor-pointer disabled:cursor-not-allowed"
            >
              <option value="">
                {programId ? "All Courses in Program" : "Select program first"}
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
              title="Clear all active filters"
            >
              <RotateCcw size={13} className="shrink-0" />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Active Course Filter Pill (when set from URL/course click) */}
        {courseId && !programId && (
          <div className="flex items-center gap-2 pt-1 border-t border-line-light">
            <span className="text-xs text-ink-muted">
              Active course filter:
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 border border-brand-200 px-3 py-1 text-xs font-semibold text-brand-800">
              <span>Course #{courseId}</span>
              <button
                type="button"
                onClick={() => {
                  setCourseId(undefined);
                  const next = new URLSearchParams(searchParams);
                  next.delete("courseId");
                  const query = next.toString();
                  navigate(
                    query
                      ? `/hope-school-rep/students?${query}`
                      : "/hope-school-rep/students",
                    {
                      replace: true,
                      preventScrollReset: true,
                    },
                  );
                  setPageNumber(1);
                }}
                className="hover:text-brand-900 transition-colors"
                aria-label="Remove course filter"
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
            <LoadingState label="Loading students tracking data..." />
          </div>
        )}

        {error && !isLoading && (
          <div className="py-12">
            <ErrorState
              error={{
                message:
                  "Could not load student tracking records. Please try again.",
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
                  ? "No matching students"
                  : "No students imported yet"
              }
              description={
                hasActiveFilters
                  ? "Try adjusting your search criteria or resetting filters."
                  : "Submit your first student batch from the Import page to start tracking."
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-ink shadow-2xs transition-all hover:bg-slate-50 hover:border-slate-300"
                  >
                    <RotateCcw size={13} className="text-ink-muted" />
                    <span>Reset all filters</span>
                  </button>
                ) : (
                  <Link
                    to="/hope-school-rep/import"
                    className="mt-3.5 inline-flex items-center gap-1.5 rounded-xl bg-brand-700 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-brand-800"
                  >
                    <FileSpreadsheet size={15} />
                    Import Students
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
                      Student
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Account Status
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Placement Status
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Program & Course
                    </th>
                    <th scope="col" className="px-5 py-3.5">
                      Import Batch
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
                          <div
                            className="font-semibold text-ink truncate"
                            title={student.fullName}
                          >
                            {student.fullName}
                          </div>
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
                            {student.accountStatus}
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
                                  title={`Class: ${p.className} · Enrolled: ${new Date(p.enrolledAt).toLocaleDateString()}`}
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
                              Awaiting Placement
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
                              Not assigned to course
                            </span>
                          )}
                        </td>

                        {/* Batch Info */}
                        <td className="px-5 py-4">
                          <Link
                            to={`/hope-school-rep/import/history/${student.importBatchId}`}
                            className="inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800 hover:underline text-xs"
                          >
                            <span>Batch #{student.importBatchId}</span>
                            <ExternalLink size={12} />
                          </Link>
                          <div className="mt-0.5 text-xs text-ink-subtle">
                            {new Date(student.importedAt).toLocaleDateString()}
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
            onPageSizeChange={(newSize) => {
              setPageSize(newSize);
              setPageNumber(1);
            }}
          />
        )}
      </div>
    </div>
  );
}
