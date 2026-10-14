import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  BookOpen,
  CheckCircle2,
  Copy,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import CourseInspector from "@/features/coordinator/components/CourseInspector";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import DuplicateCourseDialog from "@/features/coordinator/components/DuplicateCourseDialog";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import {
  Button,
  EmptyState,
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
import { programsApi } from "@/features/coordinator/api/programsApi";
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

export default function CoursesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const docked = useMediaQuery("(min-width: 1024px)");
  const [searchParams, setSearchParams] = useSearchParams();
  const initialProgramId = searchParams.get("programId") || "";

  type CourseFilters = CourseListParams & {
    search: string;
    level: CourseLevel | "";
    status: CourseStatus | "";
  };

  const filters: CourseFilters = {
    search: searchParams.get("search") || "",
    level: (searchParams.get("level") as CourseLevel | null) || "",
    status: (searchParams.get("status") as CourseStatus | null) || "",
    programId: initialProgramId ? Number(initialProgramId) : undefined,
    pageNumber: Math.max(1, Number(searchParams.get("page")) || 1),
    pageSize: Math.max(
      1,
      Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE,
    ),
  };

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
    const courseId = searchParams.get("courseId");
    if (courseId) params.set("courseId", courseId);
    setSearchParams(params, { replace: true });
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

  const programResource = useApiResource(
    (signal) => programsApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
    { queryKey: coordinatorQueryKeys.programs.list(["course-form-options"]) },
  );

  const courses = pageItems(resource.data);
  const routeParams = useParams<{ courseId?: string }>();
  const routeCourseId = routeParams.courseId
    ? Number(routeParams.courseId)
    : null;
  const validRouteId =
    routeCourseId && Number.isSafeInteger(routeCourseId) && routeCourseId > 0
      ? routeCourseId
      : null;
  const paramCourseId = Number(searchParams.get("courseId"));
  const validParamId =
    Number.isSafeInteger(paramCourseId) && paramCourseId > 0
      ? paramCourseId
      : null;

  const currentRouteId = validRouteId ?? validParamId ?? null;
  const [prevRouteId, setPrevRouteId] = useState<number | null>(currentRouteId);
  const [activeSelection, setActiveSelection] = useState<number | null>(
    currentRouteId,
  );
  const [isInspectorOpen, setIsInspectorOpen] = useState(
    Boolean(currentRouteId),
  );

  if (prevRouteId !== currentRouteId) {
    setPrevRouteId(currentRouteId);
    setActiveSelection(currentRouteId);
    setIsInspectorOpen(Boolean(currentRouteId));
  }

  // Derived selected course: Active selection takes priority over route/query param
  const selectedCourseId = activeSelection ?? currentRouteId;

  const selectCourse = (id: number) => {
    setActiveSelection(id);
    setIsInspectorOpen(true);
    navigate(coordinatorRoutes.course(id), { replace: true });
  };

  const closeInspector = () => {
    setIsInspectorOpen(false);
    setActiveSelection(null);
    navigate(coordinatorRoutes.courses, { replace: true });
  };

  const reopenInspector = () => {
    setIsInspectorOpen(true);
  };

  const openForm = (course?: CourseFormSource) => {
    setEditing(course ?? "new");
    setFeedback(null);
  };

  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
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
      setSearchParams(next, { replace: true });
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
      await invalidateAcademicOperations(queryClient);

      if (completedAction === "delete" && selectedCourseId === targetId) {
        setActiveSelection(null);
      }
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.level || filters.programId,
  );

  return (
    <>
      <div className="grid gap-6">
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
            {!isInspectorOpen && selectedCourseId && (
              <Button
                variant="secondary"
                icon={Eye}
                onClick={reopenInspector}
                className="hidden lg:inline-flex"
              >
                Show inspector
              </Button>
            )}
            <Button icon={Plus} onClick={() => openForm()}>
              Create course
            </Button>
          </div>
        </div>

        {/* Master-Detail Workspace Grid */}
        <div
          className={cn(
            "grid gap-6 items-start transition-all duration-200",
            isInspectorOpen && selectedCourseId
              ? "lg:grid-cols-[minmax(0,1fr)_460px] xl:grid-cols-[minmax(0,1fr)_480px]"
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
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/10 cursor-pointer"
                    aria-label="Filter by program"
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
                    <option value="">All programs</option>
                    {pageItems(programResource.data).map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full sm:w-auto min-w-[130px]">
                  <select
                    className="h-9 w-full rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 shadow-2xs transition-colors hover:border-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-500/10 cursor-pointer"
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

            {/* List Body */}
            {resource.loading ? (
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
                  const totalGaps =
                    course.classesMissingMentorCount +
                    course.classesMissingScheduleCount;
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
                    {
                      label: "Edit course",
                      icon: Pencil,
                      onSelect: () => openForm(course),
                    },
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
                            icon: RotateCcw,
                            divider: true,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "restore" }),
                          },
                        ]),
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
                            <span
                              className={cn(
                                "text-[14.5px] font-bold leading-snug line-clamp-1 transition-colors",
                                isSelected
                                  ? "text-brand-900"
                                  : "text-brand-950",
                              )}
                            >
                              {course.name}
                            </span>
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
                            {course.classesCount === 0 ? (
                              <span className="text-slate-400 italic">
                                No classes yet
                              </span>
                            ) : totalGaps > 0 ? (
                              <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
                                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                                <span>
                                  {course.classesMissingMentorCount > 0 &&
                                  course.classesMissingScheduleCount > 0
                                    ? `${totalGaps} setup gaps`
                                    : course.classesMissingMentorCount > 0
                                      ? `${course.classesMissingMentorCount} without mentor`
                                      : `${course.classesMissingScheduleCount} need schedule`}
                                </span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                                <CheckCircle2
                                  size={12}
                                  className="text-emerald-600"
                                />
                                <span>All ready</span>
                              </span>
                            )}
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

          {/* Docked Inspector Surface (Desktop lg+) */}
          {isInspectorOpen && selectedCourseId && docked && (
            <div className="hidden lg:block sticky top-24 self-start">
              <CourseInspector
                courseId={selectedCourseId}
                onClose={closeInspector}
                onEdit={(c) => openForm(c)}
                onDuplicate={(c) => setDuplicating(c)}
                onArchive={(c) =>
                  setLifecycleAction({ course: c, type: "archive" })
                }
                onRestore={(c) =>
                  setLifecycleAction({ course: c, type: "restore" })
                }
                onDelete={(c) =>
                  setLifecycleAction({ course: c, type: "delete" })
                }
                onCreateClass={(c) =>
                  setCreatingClassCourse({
                    id: c.id,
                    name: c.name,
                    programId: c.programId,
                  })
                }
              />
            </div>
          )}
        </div>
      </div>

      {/* Mobile Drawer Overlay (< lg) */}
      {isInspectorOpen && selectedCourseId && !docked && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:p-4 lg:hidden">
          <div
            className="fixed inset-0"
            onClick={closeInspector}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-2xl">
            <CourseInspector
              courseId={selectedCourseId}
              onClose={closeInspector}
              onEdit={(c) => openForm(c)}
              onDuplicate={(c) => setDuplicating(c)}
              onArchive={(c) =>
                setLifecycleAction({ course: c, type: "archive" })
              }
              onRestore={(c) =>
                setLifecycleAction({ course: c, type: "restore" })
              }
              onDelete={(c) =>
                setLifecycleAction({ course: c, type: "delete" })
              }
              onCreateClass={(c) =>
                setCreatingClassCourse({
                  id: c.id,
                  name: c.name,
                  programId: c.programId,
                })
              }
              className="border-none shadow-none rounded-none"
            />
          </div>
        </div>
      )}

      {/* Dialogs */}
      <CourseEditorDialog
        open={editing !== null}
        course={editing === "new" ? null : editing}
        initialProgramId={
          initialProgramId ? Number(initialProgramId) : undefined
        }
        programOptions={pageItems(programResource.data)
          .filter(
            (p) =>
              editing !== "new" ||
              (p.status !== "Completed" && p.status !== "Archived"),
          )
          .map((p) => ({
            id: p.id,
            name: p.name,
          }))}
        onClose={closeForm}
        onSaved={() =>
          setFeedback({
            tone: "success",
            text: editing === "new" ? "Course created." : "Course updated.",
          })
        }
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
          onSaved={() =>
            setFeedback({
              tone: "success",
              text: "Class created successfully in course.",
            })
          }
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
              ? "The course will become active again. Its parent program must not be archived."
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
