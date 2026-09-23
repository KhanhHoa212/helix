import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CalendarClock,
  CircleDashed,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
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
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { formatDate, formatTimeOnly } from "@/shared/utils/date";

// ─── Course avatar helper ────────────────────────────────────────────────────
const AVATAR_PALETTES = [
  { bg: "bg-brand-100", text: "text-brand-800" },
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

// ─── Readiness indicator ──────────────────────────────────────────────────────
function ReadinessIndicator({
  classesCount,
  missingMentor,
  missingSchedule,
}: {
  classesCount: number;
  missingMentor: number;
  missingSchedule: number;
}) {
  const issues = missingMentor + missingSchedule;

  if (classesCount === 0) {
    return (
      <div className="grid gap-0.5 text-right">
        <span className="flex items-center justify-end gap-1.5 text-[13.5px] font-extrabold text-ink-muted">
          <CircleDashed size={14} className="shrink-0 mb-0.5 text-ink-subtle" />
          Not started
        </span>
        <span className="text-[12px] font-medium text-ink-subtle">
          No classes
        </span>
      </div>
    );
  }

  if (issues > 0) {
    return (
      <div className="grid gap-1.5 text-right">
        <span className="flex items-center justify-end gap-1.5 text-[13.5px] font-extrabold text-[#d65518]">
          <AlertTriangle size={14} className="shrink-0 mb-0.5 text-[#d65518]" />
          {issues} {issues === 1 ? "issue" : "issues"}
        </span>
        <div className="flex flex-wrap justify-end gap-1.5">
          {missingMentor > 0 && (
            <span className="inline-flex items-center rounded-full bg-[#fff1eb] border border-[#f4c8b3]/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#a84414]">
              {missingMentor} mentor
            </span>
          )}
          {missingSchedule > 0 && (
            <span className="inline-flex items-center rounded-full bg-[#fff1eb] border border-[#f4c8b3]/40 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#a84414]">
              {missingSchedule} sched
            </span>
          )}
        </div>
      </div>
    );
  }

  return null;
}

// ─── Enrollment meter ─────────────────────────────────────────────────────────
function EnrollmentMeter({
  enrolled,
  capacity,
}: {
  enrolled: number;
  capacity: number;
}) {
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;
  const isFull = pct >= 90;
  const isEmpty = enrolled === 0;

  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn(
            "text-[13px] font-bold",
            isFull ? "text-[var(--orange-700)]" : "text-ink",
          )}
        >
          {enrolled}
          <span className="font-normal text-ink-subtle">/{capacity}</span>
        </span>
        {capacity > 0 && !isEmpty && (
          <span
            className={cn(
              "text-[11px] font-semibold",
              isFull ? "text-[var(--orange-700)]" : "text-ink-muted",
            )}
          >
            {pct}%
          </span>
        )}
      </div>
      {capacity > 0 && !isEmpty ? (
        <div
          className="h-[5px] overflow-hidden rounded-full bg-[#e5eaed]"
          role="progressbar"
          aria-label={`${enrolled} of ${capacity} enrolled`}
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <span
            className={cn(
              "block h-full rounded-full transition-all",
              isFull ? "bg-[var(--orange-600)]" : "bg-brand-600",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : capacity === 0 ? (
        <span className="text-xs text-ink-subtle">No capacity set</span>
      ) : null}
    </div>
  );
}

// ─── Sessions indicator ───────────────────────────────────────────────────────
function SessionsIndicator({
  upcoming,
  nextDate,
  nextTime,
}: {
  upcoming: number;
  nextDate: string | null;
  nextTime: string | null;
}) {
  const nextSession =
    nextDate && nextTime
      ? `${formatDate(nextDate, "DD MMM")} · ${formatTimeOnly(nextTime)}`
      : null;

  return (
    <div className="grid gap-0.5 text-right">
      <div className="flex items-center justify-end gap-1.5">
        <CalendarClock
          size={14}
          className={cn(
            "shrink-0 mb-0.5",
            upcoming > 0 ? "text-brand-600" : "text-ink-subtle",
          )}
        />
        <span
          className={cn(
            "text-[13.5px] font-extrabold",
            upcoming > 0 ? "text-ink" : "text-ink-muted",
          )}
        >
          {upcoming > 0 ? `${upcoming} upcoming` : "No upcoming"}
        </span>
      </div>
      <span className="text-[12px] font-medium text-ink-subtle">
        {nextSession || "No sessions scheduled"}
      </span>
    </div>
  );
}

type CourseFormSource = Pick<
  Course,
  "id" | "programId" | "name" | "level" | "goal" | "description" | "status"
>;
const courseStatuses = [
  { value: "", label: "All courses" },
  { value: "Active", label: "Active" },
  { value: "Archived", label: "Archived" },
];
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
  const [removing, setRemoving] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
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
  const remove = async () => {
    if (!removing || busy) return;
    setBusy(true);
    try {
      await coursesApi.delete(removing.id);
      setRemoving(null);
      setFeedback({ tone: "success", text: "Course archived." });
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
    } catch (error) {
      setFeedback({ tone: "danger", text: normalizeApiError(error).message });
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
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4 px-2">
          <div>
            <h1 className="text-[24px] font-extrabold text-brand-950">
              Courses
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              Find courses across programs and monitor their delivery setup.
            </p>
          </div>
          <Button icon={Plus} onClick={() => openForm()}>
            Create course
          </Button>
        </div>

        <div className="flex min-w-0 flex-col gap-4 rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] xl:flex-row xl:items-center xl:justify-between">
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
          <div className="flex min-w-0 w-full items-center gap-2 xl:max-w-[700px]">
            <select
              className="h-10 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink shadow-sm transition-colors focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              aria-label="Filter by program"
              value={filters.programId || ""}
              onChange={(event) => {
                const value = event.target.value;
                setFilters((current) => ({
                  ...current,
                  programId: value ? Number(value) : undefined,
                  pageNumber: 1,
                }));
              }}
            >
              <option value="">All programs</option>
              {pageItems(programResource.data).map((program) => (
                <option key={program.id} value={program.id}>
                  {program.name}
                </option>
              ))}
            </select>
            <select
              className="h-10 rounded-xl border border-line bg-canvas px-3 text-[13px] font-semibold text-ink shadow-sm transition-colors focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500"
              aria-label="Filter by level"
              value={filters.level}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  level: event.target.value as CourseLevel | "",
                  pageNumber: 1,
                }))
              }
            >
              <option value="">All levels</option>
              {["Beginner", "Elementary", "Intermediate"].map((level) => (
                <option key={level}>{level}</option>
              ))}
            </select>
            <SearchField
              value={filters.search}
              onChange={(search) =>
                setFilters((current) => ({
                  ...current,
                  search,
                  pageNumber: 1,
                }))
              }
              placeholder="Search courses…"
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
              <div className="overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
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
                          setFilters((current) => ({
                            ...current,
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
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {courses.map((course) => {
                    const palette = getCoursePalette(course.id);
                    const initials = getCourseInitials(course.name);

                    return (
                      <article
                        key={course.id}
                        className="group flex flex-col gap-5 overflow-hidden rounded-[24px] border border-black/[0.04] bg-white p-5 shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-all hover:-translate-y-1 hover:shadow-[0_12px_40px_rgb(0,0,0,0.08)]"
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex items-center gap-3.5">
                            <div
                              className={cn(
                                "grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-[14px] font-black",
                                palette.bg,
                                palette.text,
                              )}
                              aria-hidden="true"
                            >
                              {initials}
                            </div>
                            <div className="grid min-w-0 gap-1">
                              <AcademicEntityLink
                                className="truncate text-[16.5px] font-extrabold text-brand-950 hover:text-brand-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                                to={coordinatorRoutes.course(course.id)}
                              >
                                {course.name}
                              </AcademicEntityLink>
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12.5px] font-semibold text-ink-muted">
                                <StatusBadge status={course.status} />
                                <span aria-hidden="true">·</span>
                                <span>{course.level}</span>
                              </div>
                            </div>
                          </div>
                          <div className="shrink-0 -mr-2 -mt-1">
                            {course.status === "Archived" ? null : (
                              <ActionMenu
                                label={`Actions for ${course.name}`}
                                items={[
                                  {
                                    label: "Edit course",
                                    icon: Pencil,
                                    onSelect: () => openForm(course),
                                  },
                                  {
                                    label: "Archive course",
                                    icon: Trash2,
                                    tone: "danger",
                                    onSelect: () => setRemoving(course),
                                  },
                                ]}
                              />
                            )}
                          </div>
                        </div>

                        <div className="grid gap-3 rounded-[16px] bg-[#f9fbfc] p-4">
                          <div className="text-[12px] font-semibold text-ink-subtle">
                            <Link
                              to={coordinatorRoutes.program(course.programId)}
                              className="hover:text-brand-700 hover:underline"
                            >
                              {course.programName ||
                                `Program ${course.programId}`}
                            </Link>
                          </div>
                          <EnrollmentMeter
                            enrolled={course.activeEnrollmentsCount}
                            capacity={course.totalCapacity}
                          />
                        </div>

                        <div className="mt-auto grid gap-3 pt-1">
                          <div className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.03] bg-brand-50/30 p-3.5 px-4 transition-colors group-hover:bg-brand-50/60">
                            <span className="text-[11.5px] font-bold uppercase tracking-wider text-ink-subtle">
                              Schedule
                            </span>
                            <SessionsIndicator
                              upcoming={course.upcomingSessionsCount}
                              nextDate={course.nextSessionDate ?? null}
                              nextTime={course.nextSessionStartTime ?? null}
                            />
                          </div>

                          <div className="flex items-center justify-between gap-4 rounded-xl border border-black/[0.03] bg-brand-50/30 p-3.5 px-4 transition-colors group-hover:bg-brand-50/60">
                            <span className="text-[11.5px] font-bold uppercase tracking-wider text-ink-subtle">
                              Readiness
                            </span>
                            <ReadinessIndicator
                              classesCount={course.classesCount}
                              missingMentor={course.classesMissingMentorCount}
                              missingSchedule={
                                course.classesMissingScheduleCount
                              }
                            />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
                <div className="mt-2">
                  <Pagination
                    page={filters.pageNumber}
                    totalPages={pageCount(resource.data)}
                    totalCount={resource.data?.totalCount}
                    pageSize={filters.pageSize}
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
        programOptions={pageItems(programResource.data).map((program) => ({
          id: program.id,
          name: program.name,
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
        open={Boolean(removing)}
        title="Archive course?"
        description="The course will no longer be active. Existing records are retained."
        confirmLabel="Archive course"
        busy={busy}
        onCancel={() => setRemoving(null)}
        onConfirm={remove}
      />
      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      ) : null}
    </>
  );
}
