import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  BookOpen,
  CalendarClock,
  CircleDashed,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import DuplicateCourseDialog from "@/features/coordinator/components/DuplicateCourseDialog";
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
import { ErrorState } from "@/components/common/AsyncStates";
import { SkeletonState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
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
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

// Course avatar
const AVATAR_PALETTES = [
  { bg: "bg-brand-100", text: "text-brand-700" },
  { bg: "bg-[var(--orange-100)]", text: "text-[var(--orange-700)]" },
  { bg: "bg-[var(--green-100)]", text: "text-[var(--green-700)]" },
  { bg: "bg-[var(--yellow-100)]", text: "text-[var(--yellow-800)]" },
  { bg: "bg-[#f0eaff]", text: "text-[#5b21b6]" },
  { bg: "bg-[#fce7f3]", text: "text-[#9d174d]" },
];
function getCourseInitials(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}
function getCoursePalette(id: number) {
  return AVATAR_PALETTES[id % AVATAR_PALETTES.length];
}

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

function InlineEnrollmentBar({
  enrolled,
  capacity,
}: {
  enrolled: number;
  capacity: number;
}) {
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
  const isFull = pct >= 90;
  return (
    <div className="flex items-center gap-2">
      <span
        className={cn(
          "text-[13px] font-bold tabular-nums",
          isFull ? "text-[var(--orange-700)]" : "text-brand-950",
        )}
      >
        {enrolled}
        <span className="font-normal text-ink-subtle">/{capacity}</span>
      </span>
      {capacity > 0 && (
        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-line">
          <span
            className={cn(
              "block h-full rounded-full",
              isFull ? "bg-[var(--orange-600)]" : "bg-brand-500",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  );
}

export default function CoursesPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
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
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<CourseFormSource | "new" | null>(
    searchParams.get("create") === "1" ? "new" : null,
  );
  const [lifecycleAction, setLifecycleAction] =
    useState<CourseLifecycleAction | null>(null);
  const [duplicating, setDuplicating] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const openForm = (course?: CourseFormSource) => {
    setEditing(course ?? "new");
    setFeedback(null);
  };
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
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };
  const courses = pageItems(resource.data);
  const hasActiveFilters = Boolean(
    filters.search || filters.status || filters.level || filters.programId,
  );

  return (
    <>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-4 px-1">
          <div>
            <h1 className="text-[22px] font-extrabold text-brand-950">
              Courses
            </h1>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              Find courses across programs and monitor their delivery setup.
            </p>
          </div>
          <Button icon={Plus} onClick={() => openForm()}>
            Create course
          </Button>
        </div>

        <div className="flex min-w-0 flex-col gap-3 rounded-2xl border border-line bg-white px-4 py-3.5 shadow-sm xl:flex-row xl:items-center xl:justify-between">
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
          <div className="flex min-w-0 w-full items-center gap-2 xl:max-w-[640px]">
            <select
              className="h-9 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink shadow-sm transition-colors focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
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
            <select
              className="h-9 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink shadow-sm transition-colors focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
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
                <option key={l}>{l}</option>
              ))}
            </select>
            <SearchField
              value={filters.search}
              onChange={(search) =>
                setFilters((c) => ({ ...c, search, pageNumber: 1 }))
              }
              placeholder="Search courses..."
            />
          </div>
        </div>

        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            {!courses.length ? (
              <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm">
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No courses match these filters"
                      : "No courses yet"
                  }
                  description={
                    hasActiveFilters
                      ? "Clear the current filters or try a different search term."
                      : "Create the first course to begin."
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
              <>
                <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,0.9fr)_100px_120px_minmax(0,1fr)_40px] items-center gap-x-6 px-5 text-[11px] font-bold uppercase tracking-wider text-ink-subtle xl:grid">
                  <span>Course</span>
                  <span>Enrollment</span>
                  <span>Classes</span>
                  <span>Sessions</span>
                  <span>Readiness</span>
                  <span />
                </div>

                <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-sm divide-y divide-line">
                  {courses.map((course) => {
                    const palette = getCoursePalette(course.id);
                    const initials = getCourseInitials(course.name);
                    const totalIssues =
                      course.classesMissingMentorCount +
                      course.classesMissingScheduleCount;
                    const nextSession =
                      course.nextSessionDate && course.nextSessionStartTime
                        ? `${formatDate(course.nextSessionDate, "DD MMM")} · ${formatTimeOnly(course.nextSessionStartTime)}`
                        : null;

                    return (
                      <div
                        key={course.id}
                        className="group grid grid-cols-1 gap-4 px-5 py-4 transition-colors hover:bg-brand-50/30 xl:grid-cols-[minmax(0,2.2fr)_minmax(0,0.9fr)_100px_120px_minmax(0,1fr)_40px] xl:items-center xl:gap-x-6"
                      >
                        {/* Identity */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={cn(
                              "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-[13px] font-black",
                              palette.bg,
                              palette.text,
                            )}
                            aria-hidden="true"
                          >
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <AcademicEntityLink
                              className="block truncate text-[14px] font-bold text-brand-950 hover:text-brand-700 hover:underline"
                              to={coordinatorRoutes.course(course.id)}
                            >
                              {course.name}
                            </AcademicEntityLink>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-muted">
                              <StatusBadge status={course.status} />
                              <span aria-hidden>·</span>
                              <span>{course.level}</span>
                              {course.programName && (
                                <>
                                  <span aria-hidden>·</span>
                                  <Link
                                    to={coordinatorRoutes.program(
                                      course.programId,
                                    )}
                                    className="truncate max-w-[160px] hover:text-brand-700 hover:underline"
                                    title={course.programName}
                                  >
                                    {course.programName}
                                  </Link>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Enrollment */}
                        <InlineEnrollmentBar
                          enrolled={course.activeEnrollmentsCount}
                          capacity={course.totalCapacity}
                        />

                        {/* Classes */}
                        <div className="flex items-center gap-1.5 text-[13px]">
                          <BookOpen
                            size={13}
                            className="text-ink-subtle shrink-0"
                          />
                          <span className="font-semibold text-brand-950">
                            {course.classesCount}
                          </span>
                          <span className="text-ink-muted">
                            {course.classesCount === 1 ? "class" : "classes"}
                          </span>
                        </div>

                        {/* Sessions */}
                        <div className="grid gap-0.5">
                          {course.upcomingSessionsCount > 0 ? (
                            <span className="flex items-center gap-1 text-[13px] font-semibold text-brand-700">
                              <CalendarClock
                                size={13}
                                className="text-brand-500"
                              />
                              {course.upcomingSessionsCount} upcoming
                            </span>
                          ) : (
                            <span className="flex items-center gap-1 text-[13px] text-ink-muted">
                              <CircleDashed
                                size={13}
                                className="text-ink-subtle/60"
                              />
                              None
                            </span>
                          )}
                          {nextSession && (
                            <span className="text-[11px] text-ink-subtle">
                              {nextSession}
                            </span>
                          )}
                        </div>

                        {/* Readiness */}
                        <div>
                          {course.classesCount === 0 ? (
                            <span className="text-[12px] italic text-ink-subtle">
                              No classes
                            </span>
                          ) : totalIssues === 0 ? (
                            <span className="text-[12px] font-semibold text-emerald-600">
                              All ready
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#f4c8b3]/50 bg-[#fff1eb] px-2.5 py-0.5 text-[11px] font-bold text-[#a84414]">
                                <AlertTriangle size={11} />
                                {totalIssues}{" "}
                                {totalIssues === 1 ? "issue" : "issues"}
                              </span>
                              {course.classesMissingMentorCount > 0 && (
                                <span className="text-[11px] text-ink-subtle">
                                  {course.classesMissingMentorCount} mentor
                                </span>
                              )}
                              {course.classesMissingScheduleCount > 0 && (
                                <span className="text-[11px] text-ink-subtle">
                                  {course.classesMissingScheduleCount} sched
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Actions */}
                        <div className="flex justify-end">
                          <ActionMenu
                            label={`Actions for ${course.name}`}
                            items={[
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
                                      onSelect: () =>
                                        setLifecycleAction({
                                          course,
                                          type: "archive",
                                        }),
                                    },
                                  ]
                                : [
                                    {
                                      label: "Restore course",
                                      disabled:
                                        course.programStatus === "Completed" ||
                                        course.programStatus === "Archived",
                                      icon: RotateCcw,
                                      onSelect: () =>
                                        setLifecycleAction({
                                          course,
                                          type: "restore",
                                        }),
                                    },
                                  ]),
                              ...(course.classesCount === 0
                                ? [
                                    {
                                      label: "Delete permanently",
                                      icon: Trash2,
                                      tone: "danger" as const,
                                      onSelect: () =>
                                        setLifecycleAction({
                                          course,
                                          type: "delete",
                                        }),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-1">
                  <Pagination
                    page={filters.pageNumber}
                    totalPages={pageCount(resource.data)}
                    totalCount={resource.data?.totalCount}
                    pageSize={filters.pageSize}
                    onChange={(pageNumber) =>
                      setFilters((c) => ({ ...c, pageNumber }))
                    }
                    onPageSizeChange={(pageSize) =>
                      setFilters((c) => ({ ...c, pageSize, pageNumber: 1 }))
                    }
                  />
                </div>
              </>
            )}
          </>
        )}
      </div>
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
      {duplicating ? (
        <DuplicateCourseDialog
          open
          sourceCourse={duplicating}
          onClose={() => setDuplicating(null)}
          onDuplicated={(result) =>
            navigate(coordinatorRoutes.course(result.createdCourseId))
          }
        />
      ) : null}
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
