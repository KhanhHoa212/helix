import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Copy,
  Trash2,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import CourseInspector from "@/features/coordinator/components/CourseInspector";
import { courseReadiness } from "@/features/coordinator/components/courseReadiness";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import DuplicateCourseDialog from "@/features/coordinator/components/DuplicateCourseDialog";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import {
  Button,
  EmptyState,
  Modal,
  SearchField,
  StatusBadge,
  Toast,
} from "@/components/ui";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { cn } from "@/shared/utils/cn";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ActionMenu from "@/components/common/ActionMenu";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { WorkspaceBackLink } from "@/features/coordinator/components/AcademicNavigation";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import type {
  Course,
  CourseLevel,
  CourseListParams,
  CourseStatus,
} from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";

type CourseFormSource = Pick<
  Course,
  "id" | "programId" | "name" | "level" | "goal" | "description"
>;

type CourseLifecycleAction = {
  course: Course;
  type: "archive" | "restore" | "delete";
};

const courseStatuses = [
  { value: "", label: "All courses" },
  { value: "Active", label: "Active" },
  { value: "Archived", label: "Archived" },
];

function positiveId(raw: string | null | undefined) {
  return raw &&
    /^\d+$/.test(raw) &&
    Number.isSafeInteger(Number(raw)) &&
    Number(raw) > 0
    ? Number(raw)
    : null;
}

export default function CoursesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const docked = useMediaQuery("(min-width: 1280px)");
  const routeParams = useParams<{ courseId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawProgramId = searchParams.get("programId");
  const invalidProgramScope =
    rawProgramId !== null && positiveId(rawProgramId) === null;

  type CourseFilters = CourseListParams & {
    search: string;
    level: CourseLevel | "";
    status: CourseStatus | "";
    pageNumber: number;
    pageSize: number;
  };

  const filters: CourseFilters = {
    search: searchParams.get("search") || "",
    level: ["Beginner", "Elementary", "Intermediate"].includes(
      searchParams.get("level") ?? "",
    )
      ? (searchParams.get("level") as CourseLevel)
      : "",
    status: ["Active", "Archived"].includes(searchParams.get("status") ?? "")
      ? (searchParams.get("status") as CourseStatus)
      : "",
    programId: positiveId(rawProgramId) ?? undefined,
    pageNumber: positiveId(searchParams.get("page")) ?? 1,
    pageSize: [10, 20, 50, 100].includes(Number(searchParams.get("pageSize")))
      ? Number(searchParams.get("pageSize"))
      : DEFAULT_PAGE_SIZE,
  };
  const initialProgramId = filters.programId;
  const workspaceParams = new URLSearchParams(searchParams);
  ["courseId", "create", "edit", "returnTo"].forEach((key) =>
    workspaceParams.delete(key),
  );
  const workspaceSearch = workspaceParams.size ? `?${workspaceParams}` : "";
  const directoryUrl = coordinatorRoutes.courses + workspaceSearch;

  const setFilters = (updater: (current: CourseFilters) => CourseFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.level) params.set("level", next.level);
    if (next.status) params.set("status", next.status);
    if (next.programId) params.set("programId", String(next.programId));
    if (next.pageNumber && next.pageNumber > 1)
      params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE)
      params.set("pageSize", String(next.pageSize));
    navigate(`${coordinatorRoutes.courses}${params.size ? `?${params}` : ""}`, {
      replace: true,
      preventScrollReset: true,
      state: location.state,
    });
  };

  // Dialog & lifecycle states
  const [editing, setEditing] = useState<CourseFormSource | "new" | null>(
    searchParams.get("create") === "1" ? "new" : null,
  );
  const [lifecycleAction, setLifecycleAction] =
    useState<CourseLifecycleAction | null>(null);
  const [duplicating, setDuplicating] = useState<Course | null>(null);
  const [creatingClassCourse, setCreatingClassCourse] = useState<{
    id: number;
    name: string;
    programId: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const returningToDirectory = useRef(false);
  const pendingDeletedCourse = useRef<number | null>(null);

  const resource = useApiResource(
    (signal) => coursesApi.list(filters, { signal }),
    [
      filters.search,
      filters.level,
      filters.status,
      filters.programId,
      filters.pageNumber,
      filters.pageSize,
    ],
    {
      enabled: !invalidProgramScope,
      queryKey: coordinatorQueryKeys.courses.list([
        filters.search,
        filters.level,
        filters.status,
        filters.programId,
        filters.pageNumber,
        filters.pageSize,
      ]),
    },
  );

  const programResource = useProgramOptions();
  const courses = pageItems(resource.data);
  const rawSelection = routeParams.courseId ?? searchParams.get("courseId");
  const selectedCourseId = positiveId(rawSelection);
  useEffect(() => {
    // Remove the deleted cache only once its inspector has unmounted.
    const deletedCourseId = pendingDeletedCourse.current;
    if (deletedCourseId !== null && selectedCourseId !== deletedCourseId) {
      queryClient.removeQueries({
        queryKey: coordinatorQueryKeys.courses.detail(deletedCourseId),
        exact: true,
      });
      pendingDeletedCourse.current = null;
      void invalidateAcademicOperations(queryClient);
    }
  });
  const isInspectorOpen = rawSelection !== null && rawSelection !== undefined;
  const dialogOpen =
    editing !== null ||
    duplicating !== null ||
    creatingClassCourse !== null ||
    lifecycleAction !== null;

  const selectCourse = (id: number) => {
    const currentState =
      location.state && typeof location.state === "object"
        ? location.state
        : {};
    navigate(`${coordinatorRoutes.course(id)}${workspaceSearch}`, {
      replace: isInspectorOpen,
      state: {
        ...currentState,
        courseDirectoryOrigin: isInspectorOpen
          ? currentState.courseDirectoryOrigin
          : directoryUrl,
      },
    });
  };

  const closeInspector = () => {
    if (location.state?.courseDirectoryOrigin === directoryUrl) navigate(-1);
    else
      navigate(directoryUrl, {
        replace: true,
        preventScrollReset: true,
        state: location.state,
      });
    requestAnimationFrame(() => {
      const trigger = document.getElementById(
        `course-select-${selectedCourseId}`,
      );
      if (trigger) trigger.focus();
      else
        document
          .querySelector<HTMLInputElement>(
            '[aria-label="Search courses by name..."]',
          )
          ?.focus();
    });
  };

  useEffect(() => {
    if (returningToDirectory.current) {
      if (location.pathname !== coordinatorRoutes.courses) return;
      returningToDirectory.current = false;
    }
    if (
      !busy &&
      resource.data &&
      !resource.loading &&
      !resource.refreshing &&
      filters.pageNumber > pageCount(resource.data)
    ) {
      const params = new URLSearchParams(searchParams);
      const page = pageCount(resource.data);
      if (page === 1) params.delete("page");
      else params.set("page", String(page));
      navigate(
        `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`,
        { replace: true, preventScrollReset: true, state: location.state },
      );
    }
  });

  const openForm = (course?: CourseFormSource) => {
    setEditing(course ?? "new");
    setFeedback(null);
  };

  useEffect(() => {
    const editId = positiveId(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void coursesApi
      .get(editId)
      .then((detail) => {
        if (!active) return;
        setEditing(detail);
        setFeedback(null);
      })
      .catch((error) => {
        if (active)
          setFeedback({
            tone: "danger",
            text: normalizeApiError(error).message,
          });
      });
    return () => {
      active = false;
    };
  }, [searchParams]);

  const closeForm = () => {
    setEditing(null);
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith("/coordinator/")) {
      navigate(returnTo);
      return;
    }
    if (searchParams.has("create") || searchParams.has("edit")) {
      const next = new URLSearchParams(searchParams);
      next.delete("create");
      next.delete("edit");
      next.delete("returnTo");
      setSearchParams(next, { replace: true, preventScrollReset: true });
    }
  };

  const applyLifecycleAction = async () => {
    if (!lifecycleAction || busy) return;
    setBusy(true);
    setLifecycleError(null);
    try {
      if (lifecycleAction.type === "archive") {
        await coursesApi.archive(lifecycleAction.course.id);
      } else if (lifecycleAction.type === "restore") {
        await coursesApi.restore(lifecycleAction.course.id);
      } else {
        await coursesApi.deletePermanently(lifecycleAction.course.id);
      }
      const completedAction = lifecycleAction.type;
      const targetId = lifecycleAction.course.id;
      setLifecycleAction(null);
      setFeedback({
        tone: "success",
        text:
          completedAction === "archive"
            ? "Course archived."
            : completedAction === "restore"
              ? "Course restored."
              : "Unused course permanently deleted.",
      });
      const nextStatus = completedAction === "archive" ? "Archived" : "Active";
      if (
        selectedCourseId === targetId &&
        (completedAction === "delete" ||
          (filters.status && filters.status !== nextStatus))
      ) {
        returningToDirectory.current = true;
        navigate(directoryUrl, {
          replace: true,
          preventScrollReset: true,
          state: location.state,
        });
      }
      if (completedAction === "delete") {
        pendingDeletedCourse.current = targetId;
        return;
      }
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.level || filters.programId,
  );

  const inspector = selectedCourseId ? (
    <CourseInspector
      courseId={selectedCourseId}
      onClose={closeInspector}
      onEdit={openForm}
      onDuplicate={(course) => setDuplicating(course)}
      onArchive={(course) => setLifecycleAction({ course, type: "archive" })}
      onRestore={(course) => setLifecycleAction({ course, type: "restore" })}
      onDelete={(course) => setLifecycleAction({ course, type: "delete" })}
      onCreateClass={(course) =>
        setCreatingClassCourse({
          id: course.id,
          name: course.name,
          programId: course.programId,
        })
      }
      className={docked ? undefined : "border-none shadow-none rounded-none"}
    />
  ) : (
    <div className="rounded-xl border border-line bg-white p-5">
      <ErrorState error={{ message: "Invalid course identifier." }} />
      <Button variant="secondary" onClick={closeInspector}>
        Back to courses
      </Button>
    </div>
  );

  return (
    <>
      <div className="grid gap-6">
        <WorkspaceBackLink />
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-2">
          <div>
            <h1 className="text-[24px] font-extrabold text-brand-950">
              Courses
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              Explore courses across programs and inspect their delivery
              readiness.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button icon={Plus} onClick={() => openForm()}>
              Create course
            </Button>
          </div>
        </div>

        {/* Master-Detail Workspace Grid */}
        <div
          className={cn(
            "grid gap-6 items-start transition-all duration-200",
            isInspectorOpen && docked
              ? "grid-cols-[minmax(0,1fr)_480px]"
              : "grid-cols-1",
          )}
        >
          {/* Master List Card */}
          <div className="overflow-hidden rounded-[20px] border border-slate-200/90 bg-white shadow-[0_4px_20px_rgb(6,43,74,0.03)]">
            {/* Integrated Control Toolbar */}
            <div className="flex flex-col gap-3.5 border-b border-slate-100 p-3.5 sm:px-5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <StatusFilterTabs
                  items={courseStatuses.map((item) => ({
                    ...item,
                    count:
                      item.value === filters.status && !resource.refreshing
                        ? resource.data?.totalCount
                        : undefined,
                  }))}
                  value={filters.status}
                  disabled={resource.loading}
                  onChange={(status) =>
                    setFilters((current) => ({
                      ...current,
                      status: status as CourseStatus | "",
                      pageNumber: 1,
                    }))
                  }
                />
              </div>

              {/* Filters Bar: Search + Program + Level */}
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="flex-1 min-w-[200px]">
                  <SearchField
                    value={filters.search}
                    onChange={(search) =>
                      setFilters((c) => ({ ...c, search, pageNumber: 1 }))
                    }
                    placeholder="Search courses by name..."
                  />
                </div>

                <div className="w-full sm:w-auto min-w-[160px]">
                  <select
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
                    aria-label="Filter by program"
                    disabled={
                      programResource.loading || Boolean(programResource.error)
                    }
                    value={filters.programId || ""}
                    onChange={(e) => {
                      const v = e.target.value;
                      setFilters((c) => ({
                        ...c,
                        programId: v ? Number(v) : undefined,
                        pageNumber: 1,
                      }));
                    }}
                  >
                    <option value="">
                      {programResource.loading
                        ? "Loading programs…"
                        : programResource.error
                          ? "Programs unavailable"
                          : "All programs"}
                    </option>
                    {filters.programId &&
                      !(programResource.data ?? []).some(
                        (p) => p.id === filters.programId,
                      ) && (
                        <option value={filters.programId}>
                          Program #{filters.programId}
                        </option>
                      )}
                    {(programResource.data ?? []).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-auto min-w-[130px]">
                  <select
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 cursor-pointer"
                    aria-label="Filter by level"
                    value={filters.level}
                    onChange={(e) =>
                      setFilters((c) => ({
                        ...c,
                        level: e.target.value as CourseLevel | "",
                        pageNumber: 1,
                      }))
                    }
                  >
                    <option value="">All levels</option>
                    {["Beginner", "Elementary", "Intermediate"].map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {programResource.error && (
              <div role="alert" className="px-5 py-2 text-xs text-red-700">
                Program filters could not be loaded.{" "}
                <button
                  type="button"
                  onClick={programResource.reload}
                  className="underline"
                >
                  Try again
                </button>
              </div>
            )}
            {selectedCourseId &&
              !resource.loading &&
              !resource.error &&
              !courses.some((course) => course.id === selectedCourseId) && (
                <p
                  role="status"
                  className="border-b border-line px-5 py-2 text-xs text-ink-muted"
                >
                  The selected course is outside this result page. Your filters
                  are unchanged.
                </p>
              )}
            {/* List Body */}
            {invalidProgramScope ? (
              <div className="p-5">
                <ErrorState
                  error={{
                    message: "Invalid program identifier in the course filter.",
                  }}
                />
                <Button
                  variant="secondary"
                  onClick={() =>
                    setFilters((current) => ({
                      ...current,
                      programId: undefined,
                      pageNumber: 1,
                    }))
                  }
                >
                  Clear program filter
                </Button>
              </div>
            ) : resource.loading ? (
              <div className="p-5">
                <SkeletonState />
              </div>
            ) : resource.error ? (
              <div className="p-5">
                <ErrorState error={resource.error} onRetry={resource.reload} />
              </div>
            ) : !courses.length ? (
              <div className="p-6">
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No courses match these filters"
                      : "No courses yet"
                  }
                  description={
                    hasActiveFilters
                      ? "Clear the current filters or try searching for another course name."
                      : "Create the first course to begin organizing learning content."
                  }
                  action={
                    hasActiveFilters ? (
                      <Button
                        className="mt-3"
                        variant="secondary"
                        onClick={() =>
                          setFilters((c) => ({
                            ...c,
                            search: "",
                            status: "",
                            level: "",
                            programId: undefined,
                            pageNumber: 1,
                          }))
                        }
                      >
                        Clear filters
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <ul
                className="divide-y divide-slate-100"
                role="list"
                aria-label="Courses list"
              >
                {courses.map((course) => {
                  const isSelected =
                    selectedCourseId !== null &&
                    Number(course.id) === Number(selectedCourseId) &&
                    isInspectorOpen;
                  const readiness = courseReadiness(course);
                  const progressPct =
                    course.totalCapacity > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (course.activeEnrollmentsCount /
                              course.totalCapacity) *
                              100,
                          ),
                        )
                      : 0;

                  const actionMenuItems = [
                    ...(course.status !== "Archived"
                      ? [
                          {
                            label: "Edit course",
                            icon: Pencil,
                            onSelect: () => openForm(course),
                          },
                        ]
                      : []),
                    {
                      label: "Duplicate course",
                      icon: Copy,
                      onSelect: () => setDuplicating(course),
                    },
                    ...(course.status !== "Archived"
                      ? [
                          {
                            label: "Archive course",
                            icon: Archive,
                            tone: "danger" as const,
                            divider: true,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "archive" }),
                          },
                        ]
                      : [
                          {
                            label: "Restore course",
                            disabled:
                              course.programStatus === "Completed" ||
                              course.programStatus === "Archived",
                            icon: RotateCcw,
                            divider: true,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "restore" }),
                          },
                        ]),
                    ...(course.classesCount === 0
                      ? [
                          {
                            label: "Delete permanently",
                            icon: Trash2,
                            tone: "danger" as const,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "delete" }),
                          },
                        ]
                      : []),
                  ];

                  return (
                    <li
                      key={course.id}
                      onClick={() => selectCourse(course.id)}
                      className={cn(
                        "group relative flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 px-4 sm:px-5 py-3.5 cursor-pointer transition-all duration-150",
                        isSelected ? "bg-[#eff7fd]" : "hover:bg-slate-50/70",
                      )}
                    >
                      {isSelected && (
                        <span
                          className="absolute inset-y-0 left-0 w-1 bg-[#1683d2]"
                          aria-hidden="true"
                        />
                      )}
                      {/* Left: Book Icon + Identity + Readiness info */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className={cn(
                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors mt-0.5 sm:mt-0",
                            isSelected
                              ? "bg-brand-100/90 text-brand-700"
                              : "bg-slate-100 text-slate-500 group-hover:bg-slate-200/70 group-hover:text-slate-700",
                          )}
                          aria-hidden="true"
                        >
                          <BookOpen size={16} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              id={`course-select-${course.id}`}
                              aria-pressed={isSelected}
                              onClick={(event) => {
                                event.stopPropagation();
                                selectCourse(course.id);
                              }}
                              className={cn(
                                "min-w-0 border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug break-words transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                isSelected
                                  ? "text-brand-900"
                                  : "text-brand-950",
                              )}
                            >
                              {course.name}
                            </button>
                            {course.status !== "Active" && (
                              <StatusBadge status={course.status} />
                            )}
                            <span className="rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                              {course.level}
                            </span>
                          </div>

                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                            {course.programName && (
                              <>
                                <span className="font-medium text-slate-600 truncate max-w-[200px]">
                                  {course.programName}
                                </span>
                                <span className="text-slate-300">·</span>
                              </>
                            )}
                            <span className="font-medium text-slate-600">
                              {course.classesCount}{" "}
                              {course.classesCount === 1 ? "class" : "classes"}
                            </span>
                            <span className="text-slate-300">·</span>
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-medium",
                                readiness.closed || readiness.preparing
                                  ? "text-slate-500"
                                  : readiness.hasGaps
                                    ? "text-amber-800"
                                    : "text-slate-600",
                              )}
                            >
                              {!readiness.closed &&
                                !readiness.hasGaps &&
                                course.operationalClassesCount > 0 && (
                                  <CheckCircle2
                                    size={12}
                                    className="text-emerald-600"
                                  />
                                )}
                              {readiness.text}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Enrollment Capacity + Action Menu */}
                      <div className="flex shrink-0 items-center gap-3 sm:justify-end">
                        <div className="text-left sm:text-right">
                          <div className="text-[12.5px] font-bold text-brand-950 tabular-nums">
                            {course.activeEnrollmentsCount}{" "}
                            <span className="text-[11px] font-normal text-slate-400">
                              / {course.totalCapacity} seats
                            </span>
                          </div>
                          {course.totalCapacity > 0 ? (
                            <div className="text-[11px] font-medium text-slate-400 tabular-nums">
                              {progressPct}% capacity
                            </div>
                          ) : (
                            <div className="text-[11px] text-slate-400">
                              No capacity
                            </div>
                          )}
                        </div>

                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="shrink-0"
                        >
                          <ActionMenu
                            label={`Actions for ${course.name}`}
                            items={actionMenuItems}
                            size="sm"
                          />
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Pagination */}
            {pageCount(resource.data) > 1 && (
              <div className="border-t border-slate-100 p-3 sm:px-5">
                <Pagination
                  page={filters.pageNumber}
                  totalPages={pageCount(resource.data)}
                  totalCount={resource.data?.totalCount}
                  pageSize={filters.pageSize}
                  hideOnSinglePage
                  onChange={(pageNumber) =>
                    setFilters((current) => ({ ...current, pageNumber }))
                  }
                  onPageSizeChange={(pageSize) =>
                    setFilters((current) => ({
                      ...current,
                      pageSize,
                      pageNumber: 1,
                    }))
                  }
                />
              </div>
            )}
          </div>

          {isInspectorOpen && docked && (
            <div className="sticky top-24 self-start">{inspector}</div>
          )}
        </div>
      </div>
      <Modal
        open={isInspectorOpen && !docked && !dialogOpen}
        onClose={closeInspector}
        title="Course overview"
        presentation="sheet"
        hideHeader
        contentClassName="p-0"
      >
        {inspector}
      </Modal>

      {/* Dialogs */}
      <CourseEditorDialog
        open={editing !== null}
        course={editing === "new" ? null : editing}
        initialProgramId={
          initialProgramId ? Number(initialProgramId) : undefined
        }
        onClose={closeForm}
        onSaved={(saved) => {
          if (editing === "new") selectCourse(saved.id);
          setFeedback({
            tone: "success",
            text: editing === "new" ? "Course created." : "Course updated.",
          });
        }}
      />

      {duplicating ? (
        <DuplicateCourseDialog
          open
          sourceCourse={duplicating}
          onClose={() => setDuplicating(null)}
          onDuplicated={(result) => {
            setDuplicating(null);
            selectCourse(result.createdCourseId);
          }}
        />
      ) : null}

      {creatingClassCourse ? (
        <ClassEditorDialog
          open
          courseId={creatingClassCourse.id}
          courseName={creatingClassCourse.name}
          programId={creatingClassCourse.programId}
          onClose={() => setCreatingClassCourse(null)}
          onSaved={(saved) => {
            setFeedback({
              tone: "success",
              text: "Class created successfully in course.",
            });
            const params = new URLSearchParams({
              courseId: String(saved.courseId),
              programId: String(creatingClassCourse.programId),
            });
            navigate(`${coordinatorRoutes.classSetup(saved.id)}?${params}`, {
              state: {
                backTo: location.pathname + location.search + location.hash,
              },
            });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(lifecycleAction)}
        title={
          lifecycleAction?.type === "archive"
            ? "Archive course?"
            : lifecycleAction?.type === "restore"
              ? "Restore course?"
              : "Delete unused course permanently?"
        }
        description={
          lifecycleAction?.type === "archive"
            ? "The course will become read-only in the workspace. Active enrollments and Upcoming or In Progress classes must be resolved first. Existing records are retained."
            : lifecycleAction?.type === "restore"
              ? "The course will become active again. Its parent program must be Draft or Active. Child class statuses are unchanged."
              : "This permanently removes the course and cannot be undone. Only a course with no classes can be deleted."
        }
        confirmLabel={
          lifecycleAction?.type === "archive"
            ? "Archive course"
            : lifecycleAction?.type === "restore"
              ? "Restore course"
              : "Delete permanently"
        }
        tone={lifecycleAction?.type === "restore" ? "primary" : "danger"}
        busy={busy}
        error={lifecycleError}
        onCancel={() => {
          setLifecycleAction(null);
          setLifecycleError(null);
        }}
        onConfirm={applyLifecycleAction}
      />

      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
