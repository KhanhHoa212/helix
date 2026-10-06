import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Archive,
  CalendarClock,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  BookOpen,
  Users,
  User,
  Copy,
  MessageCircle,
  BarChart2,
  GraduationCap,
  Globe,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AcademicEntityLink } from "@/features/coordinator/components/AcademicNavigation";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";
import DuplicateProgramDialog from "@/features/coordinator/components/DuplicateProgramDialog";
import { Button, EmptyState, SearchField, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDate } from "@/shared/utils/date";
import type {
  Program,
  ProgramListParams,
  ProgramStatus,
} from "@/features/coordinator/types";
import type { FeedbackMessage } from "@/shared/types/api";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import { cn } from "@/shared/utils/cn";

// ─── Program avatar helper ────────────────────────────────────────────────────
const AVATAR_PALETTES = [
  { bg: "bg-blue-50", text: "text-blue-500" },
  { bg: "bg-purple-50", text: "text-purple-500" },
  { bg: "bg-green-50", text: "text-green-500" },
  { bg: "bg-orange-50", text: "text-orange-500" },
  { bg: "bg-pink-50", text: "text-pink-500" },
  { bg: "bg-emerald-50", text: "text-emerald-500" },
];

const AVATAR_ICONS = [
  BookOpen,
  MessageCircle,
  BarChart2,
  GraduationCap,
  Users,
  Globe,
];

function getProgramPalette(id: number) {
  return AVATAR_PALETTES[id % AVATAR_PALETTES.length];
}

function getProgramIcon(id: number) {
  return AVATAR_ICONS[id % AVATAR_ICONS.length];
}

function ProgramStatusBadge({ status }: { status: string }) {
  let color = "bg-surface-muted text-ink-muted border-line";
  let dot = "bg-ink-muted";

  if (status === "Active") {
    color = "bg-[#ecfdf3] text-[#027a48]";
    dot = "bg-[#12b76a]";
  } else if (status === "Completed") {
    color = "bg-[#f4ebff] text-[#6941c6]";
    dot = "bg-[#9e77ed]";
  } else if (status === "Draft") {
    color = "bg-[#f1f5f9] text-[#475569]";
    dot = "bg-[#94a3b8]";
  } else if (status === "Archived") {
    color = "bg-[#fdf2fa] text-[#c11574]";
    dot = "bg-[#e31b54]";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-bold",
        color,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)}></span>
      {status}
    </span>
  );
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
      <div className="flex items-center gap-2 text-[13px] font-medium text-ink-muted">
        <AlertTriangle size={16} strokeWidth={1.5} className="text-ink-muted" />
        No classes
      </div>
    );
  }

  if (issues > 0) {
    return (
      <div className="flex items-center gap-2 text-[13px] font-bold text-[var(--red-600)]">
        <AlertTriangle size={16} strokeWidth={2} />
        {issues} {issues === 1 ? "issue" : "issues"}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 text-[13px] font-medium text-ink-muted">
      <AlertTriangle size={16} strokeWidth={1.5} className="text-ink-muted" />
      No issues
    </div>
  );
}

// ─── Enrollment meter ─────────────────────────────────────────────────────────
function EnrollmentColumn({
  enrolled,
  capacity,
}: {
  enrolled: number;
  capacity: number;
}) {
  const pct = capacity > 0 ? Math.round((enrolled / capacity) * 100) : 0;

  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex items-start gap-3">
        <User
          size={20}
          strokeWidth={1.5}
          className="mt-[1px] shrink-0 text-ink-muted"
        />
        <div className="flex flex-col leading-none gap-1.5 min-w-0">
          <span className="text-[15px] font-bold text-ink-dark truncate">
            {enrolled}{" "}
            <span className="font-normal text-ink-subtle">/ {capacity}</span>
          </span>
          <span className="text-[12px] font-medium text-ink-subtle">
            Enrolled
          </span>
        </div>
      </div>
      <div className="flex items-center gap-3 pl-8">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div
            className="h-full bg-brand-600 rounded-full"
            style={{ width: `${Math.min(100, pct)}%` }}
          />
        </div>
        <span className="shrink-0 text-[12px] font-semibold leading-none text-ink-muted">
          {pct}%
        </span>
      </div>
    </div>
  );
}

// ─── Form + constants ─────────────────────────────────────────────────────────
const programStatuses = [
  { value: "", label: "All programs" },
  { value: "Draft", label: "Draft" },
  { value: "Active", label: "Active" },
  { value: "Completed", label: "Completed" },
  { value: "Archived", label: "Archived" },
];

export default function ProgramsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  type ProgramFilters = ProgramListParams & {
    search: string;
    status: ProgramStatus | "";
  };
  const filters: ProgramFilters = {
    search: searchParams.get("search") || "",
    status: (searchParams.get("status") as ProgramStatus | null) || "",
    pageNumber: Math.max(1, Number(searchParams.get("page")) || 1),
    pageSize: Math.max(
      1,
      Number(searchParams.get("pageSize")) || DEFAULT_PAGE_SIZE,
    ),
  };
  const setFilters = (updater: (current: ProgramFilters) => ProgramFilters) => {
    const next = updater(filters);
    const params = new URLSearchParams();
    if (next.search) params.set("search", next.search);
    if (next.status) params.set("status", next.status);
    if (next.pageNumber && next.pageNumber > 1)
      params.set("page", String(next.pageNumber));
    if (next.pageSize && next.pageSize !== DEFAULT_PAGE_SIZE)
      params.set("pageSize", String(next.pageSize));
    setSearchParams(params, { replace: true });
  };
  const [editing, setEditing] = useState<Program | "new" | null>(null);
  const [duplicating, setDuplicating] = useState<Program | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<{
    program: Program;
    type: "archive" | "restore" | "delete";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const openForm = (program?: Program) => {
    setEditing(program ?? "new");
    setFeedback(null);
  };
  const resource = useApiResource(
    (signal) => programsApi.list(filters, { signal }),
    [filters.search, filters.status, filters.pageNumber, filters.pageSize],
    {
      queryKey: coordinatorQueryKeys.programs.list([
        filters.search,
        filters.status,
        filters.pageNumber,
        filters.pageSize,
      ]),
    },
  );
  const programs = pageItems(resource.data);
  const hasActiveFilters = Boolean(filters.search || filters.status);
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void programsApi
      .get(editId)
      .then((detail) => {
        if (!active) return;
        setEditing({ ...detail, coursesCount: detail.courses.length });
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
    if (searchParams.has("edit")) {
      const next = new URLSearchParams(searchParams);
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
        await programsApi.archive(lifecycleAction.program.id);
      } else if (lifecycleAction.type === "restore") {
        await programsApi.restore(lifecycleAction.program.id);
      } else {
        await programsApi.deletePermanently(lifecycleAction.program.id);
      }
      const completedAction = lifecycleAction.type;
      setLifecycleAction(null);
      setFeedback({
        tone: "success",
        text:
          completedAction === "archive"
            ? "Program archived."
            : completedAction === "restore"
              ? "Program restored as Draft."
              : "Unused program permanently deleted.",
      });
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4 px-2">
          <div>
            <h1 className="text-[24px] font-extrabold text-brand-950">
              Programs
            </h1>
            <p className="mt-1 text-[14px] text-ink-muted">
              Find programs, review their delivery readiness, and continue into
              the academic structure.
            </p>
          </div>
          <Button icon={Plus} onClick={() => openForm()}>
            Create program
          </Button>
        </div>

        <div className="flex flex-col gap-4 rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_8px_30px_rgb(0,0,0,0.04)] sm:flex-row sm:items-center sm:justify-between">
          <StatusFilterTabs
            items={programStatuses.map((item) => ({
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
                status: status as ProgramStatus | "",
                pageNumber: 1,
              }))
            }
          />
          <div className="w-full sm:max-w-[320px]">
            <SearchField
              value={filters.search}
              onChange={(search) =>
                setFilters((current) => ({
                  ...current,
                  search,
                  pageNumber: 1,
                }))
              }
              placeholder="Search programs…"
            />
          </div>
        </div>

        {resource.loading ? (
          <SkeletonState />
        ) : resource.error ? (
          <ErrorState error={resource.error} onRetry={resource.reload} />
        ) : (
          <>
            {!programs.length ? (
              <div className="overflow-hidden rounded-[24px] border border-black/[0.04] bg-white shadow-[0_8px_30px_rgb(0,0,0,0.04)]">
                <EmptyState
                  title={
                    hasActiveFilters
                      ? "No programs match these filters"
                      : "No programs yet"
                  }
                  description={
                    hasActiveFilters
                      ? "Clear the current filters or try a different search term."
                      : "Create the first program to begin building the academic structure."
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
                <div className="overflow-hidden rounded-[20px] border border-line bg-white shadow-sm">
                  <ul className="m-0 p-0 divide-y divide-line">
                    {programs.map((program) => {
                      const palette = getProgramPalette(program.id);
                      const Icon = getProgramIcon(program.id);

                      let period = "Dates not set";
                      if (program.startDate && program.endDate)
                        period = `${formatDate(program.startDate)} - ${formatDate(program.endDate)}`;
                      else if (program.startDate)
                        period = `From ${formatDate(program.startDate)}`;
                      else if (program.endDate)
                        period = `Until ${formatDate(program.endDate)}`;

                      return (
                        <li
                          key={program.id}
                          className="group flex flex-col xl:flex-row xl:items-center justify-between gap-6 px-6 py-6 transition-colors hover:bg-surface-muted/30"
                        >
                          {/* Left: Info */}
                          <div className="flex items-start gap-5 flex-1 min-w-0 pr-8">
                            <div
                              className={cn(
                                "grid h-[64px] w-[64px] shrink-0 place-items-center rounded-[16px]",
                                palette.bg,
                                palette.text,
                              )}
                              aria-hidden="true"
                            >
                              <Icon size={28} strokeWidth={1.5} />
                            </div>
                            <div className="grid min-w-0 gap-2 mt-1">
                              <div className="flex items-center gap-3 min-w-0">
                                <AcademicEntityLink
                                  className="truncate min-w-0 text-[18px] font-extrabold text-brand-950 hover:text-brand-700 hover:underline focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
                                  to={coordinatorRoutes.program(program.id)}
                                  title={program.name}
                                >
                                  {program.name}
                                </AcademicEntityLink>
                                <div className="shrink-0">
                                  <ProgramStatusBadge status={program.status} />
                                </div>
                              </div>
                              {program.description ? (
                                <p
                                  className="line-clamp-2 text-[14px] leading-relaxed text-ink-muted"
                                  title={program.description}
                                >
                                  {program.description}
                                </p>
                              ) : null}
                            </div>
                          </div>

                          {/* Right: Metrics & Actions */}
                          <div className="flex items-center gap-8 xl:gap-12 shrink-0 max-xl:pl-[84px] max-xl:w-full max-sm:flex-wrap">
                            {/* Courses & Classes */}
                            <div className="flex items-center gap-8 min-w-[140px]">
                              <div className="flex items-start gap-3">
                                <Copy
                                  size={20}
                                  strokeWidth={1.5}
                                  className="mt-[2px] text-ink-muted"
                                />
                                <div className="flex flex-col leading-none gap-1.5">
                                  <span className="text-[15px] font-bold text-ink-dark">
                                    {program.coursesCount}
                                  </span>
                                  <span className="text-[12px] font-medium text-ink-subtle">
                                    Courses
                                  </span>
                                </div>
                              </div>
                              <div className="flex items-start gap-3">
                                <Users
                                  size={20}
                                  strokeWidth={1.5}
                                  className="mt-[2px] text-ink-muted"
                                />
                                <div className="flex flex-col leading-none gap-1.5">
                                  <span className="text-[15px] font-bold text-ink-dark">
                                    {program.classesCount}
                                  </span>
                                  <span className="text-[12px] font-medium text-ink-subtle">
                                    Classes
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Enrollment */}
                            <div className="w-[140px] xl:w-[160px]">
                              <EnrollmentColumn
                                enrolled={program.activeEnrollmentsCount}
                                capacity={program.totalCapacity}
                              />
                            </div>

                            {/* Dates & Readiness */}
                            <div className="flex flex-col gap-2.5 w-[160px] xl:w-[180px]">
                              <div className="flex items-center gap-2 text-[13px] text-ink-muted font-medium truncate">
                                <CalendarClock
                                  size={16}
                                  strokeWidth={1.5}
                                  className="shrink-0 text-ink-muted"
                                />
                                <span className="truncate">{period}</span>
                              </div>
                              <ReadinessIndicator
                                classesCount={program.classesCount}
                                missingMentor={
                                  program.classesMissingMentorCount
                                }
                                missingSchedule={
                                  program.classesMissingScheduleCount
                                }
                              />
                            </div>

                            {/* Actions */}
                            <div className="flex items-center justify-end gap-2 ml-auto shrink-0 min-w-[140px]">
                              <AcademicEntityLink
                                to={coordinatorRoutes.program(program.id)}
                                className="hidden sm:flex items-center justify-center h-9 px-4 rounded-lg bg-white border border-line text-[13px] font-semibold text-ink-dark shadow-sm hover:bg-surface-muted hover:text-brand-700 transition-colors"
                              >
                                Open Program &rarr;
                              </AcademicEntityLink>
                              <div className="w-8 flex justify-center shrink-0">
                                <ActionMenu
                                  label={`Actions for ${program.name}`}
                                  items={[
                                    ...(program.status !== "Archived"
                                      ? [
                                          {
                                            label: "Edit program",
                                            icon: Pencil,
                                            onSelect: () => openForm(program),
                                          },
                                        ]
                                      : []),
                                    {
                                      label: "Duplicate program",
                                      icon: Copy,
                                      onSelect: () => setDuplicating(program),
                                    },
                                    ...(program.status !== "Archived"
                                      ? [
                                          {
                                            label: "Archive program",
                                            icon: Archive,
                                            tone: "danger" as const,
                                            onSelect: () =>
                                              setLifecycleAction({
                                                program,
                                                type: "archive",
                                              }),
                                          },
                                        ]
                                      : [
                                          {
                                            label: "Restore as Draft",
                                            icon: RotateCcw,
                                            onSelect: () =>
                                              setLifecycleAction({
                                                program,
                                                type: "restore",
                                              }),
                                          },
                                        ]),
                                    ...(program.coursesCount === 0
                                      ? [
                                          {
                                            label: "Delete permanently",
                                            icon: Trash2,
                                            tone: "danger" as const,
                                            onSelect: () =>
                                              setLifecycleAction({
                                                program,
                                                type: "delete",
                                              }),
                                          },
                                        ]
                                      : []),
                                  ]}
                                />
                              </div>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
                {pageCount(resource.data) > 1 && (
                  <div className="mt-2">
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
              </>
            )}
          </>
        )}
      </div>
      <ProgramEditorDialog
        open={editing !== null}
        program={editing === "new" ? null : editing}
        onClose={closeForm}
        onSaved={() =>
          setFeedback({
            tone: "success",
            text: editing === "new" ? "Program created." : "Program updated.",
          })
        }
      />
      {duplicating ? (
        <DuplicateProgramDialog
          open
          sourceProgram={duplicating}
          onClose={() => setDuplicating(null)}
          onDuplicated={(result) => {
            setDuplicating(null);
            navigate(coordinatorRoutes.program(result.createdProgramId));
          }}
        />
      ) : null}
      <ConfirmDialog
        open={Boolean(lifecycleAction)}
        title={
          lifecycleAction?.type === "archive"
            ? "Archive program?"
            : lifecycleAction?.type === "restore"
              ? "Restore program as Draft?"
              : "Delete unused program permanently?"
        }
        description={
          lifecycleAction?.type === "archive"
            ? "The program will become read-only. Active courses, operational classes, and active enrollments must be resolved first. Existing records are retained."
            : lifecycleAction?.type === "restore"
              ? "The program will return as Draft so its structure can be reviewed before activation. Child courses remain archived."
              : "This permanently removes the program and cannot be undone. Only a program with no courses can be deleted."
        }
        confirmLabel={
          lifecycleAction?.type === "archive"
            ? "Archive program"
            : lifecycleAction?.type === "restore"
              ? "Restore as Draft"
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
