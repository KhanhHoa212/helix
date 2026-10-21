import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarClock,
  CheckCircle2,
  Copy,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";
import DuplicateProgramDialog from "@/features/coordinator/components/DuplicateProgramDialog";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import ProgramInspector from "@/features/coordinator/components/ProgramInspector";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { Button, EmptyState, Modal, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { useMediaQuery } from "@/shared/hooks/useMediaQuery";
import { formatDate } from "@/shared/utils/date";
import type {
  Program,
  ProgramDetail,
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

function ProgramStatusBadge({ status }: { status: string }) {
  let color = "bg-slate-100 text-slate-700 ring-slate-200/70";
  let dot = "bg-slate-400";

  if (status === "Active") {
    color = "bg-emerald-50 text-emerald-700 ring-emerald-200/80";
    dot = "bg-emerald-500";
  } else if (status === "Completed") {
    color = "bg-purple-50 text-purple-700 ring-purple-200/80";
    dot = "bg-purple-500";
  } else if (status === "Draft") {
    color = "bg-slate-100 text-slate-600 ring-slate-200/70";
    dot = "bg-slate-400";
  } else if (status === "Archived") {
    color = "bg-rose-50 text-rose-700 ring-rose-200/80";
    dot = "bg-rose-500";
  }

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset",
        color,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dot)} />
      {status}
    </span>
  );
}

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
  const location = useLocation();
  const docked = useMediaQuery("(min-width: 1280px)");
  const routeParams = useParams<{ programId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  type ProgramFilters = ProgramListParams & {
    search: string;
    status: ProgramStatus | "";
    pageNumber: number;
    pageSize: number;
  };

  const filters: ProgramFilters = {
    search: searchParams.get("search") || "",
    status: programStatuses.some(
      (item) => item.value === searchParams.get("status"),
    )
      ? (searchParams.get("status") as ProgramStatus | "")
      : "",
    pageNumber: Number.isSafeInteger(Number(searchParams.get("page")))
      ? Math.max(1, Number(searchParams.get("page")) || 1)
      : 1,
    pageSize: [10, 20, 50, 100].includes(Number(searchParams.get("pageSize")))
      ? Number(searchParams.get("pageSize"))
      : DEFAULT_PAGE_SIZE,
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
    navigate(
      `${coordinatorRoutes.programs}${params.size ? `?${params}` : ""}`,
      {
        replace: true,
        state: location.state,
      },
    );
  };

  const routeProgramId = routeParams.programId
    ? Number(routeParams.programId)
    : null;
  const validRouteId =
    routeParams.programId &&
    /^\d+$/.test(routeParams.programId) &&
    routeProgramId &&
    Number.isSafeInteger(routeProgramId) &&
    routeProgramId > 0
      ? routeProgramId
      : null;

  // The URL owns selection so deep links and browser history cannot drift.
  const isInspectorOpen = Boolean(routeParams.programId);

  // Dialog & Mutation States
  const [editing, setEditing] = useState<Program | "new" | null>(null);
  const [duplicating, setDuplicating] = useState<Program | null>(null);
  const [creatingCourseProgram, setCreatingCourseProgram] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [lifecycleAction, setLifecycleAction] = useState<{
    program: Program | ProgramDetail;
    type: "archive" | "restore" | "delete";
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const returningToDirectory = useRef(false);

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

  const selectedProgramId = validRouteId;
  const directoryUrl = `${coordinatorRoutes.programs}${location.search}`;
  const dialogOpen =
    editing !== null ||
    duplicating !== null ||
    creatingCourseProgram !== null ||
    lifecycleAction !== null;

  useEffect(() => {
    // Router navigation may commit after query invalidation. Never normalize
    // a stale selected route while a lifecycle action is returning to the list.
    if (returningToDirectory.current) {
      if (location.pathname !== coordinatorRoutes.programs) return;
      returningToDirectory.current = false;
    }
    if (
      !busy &&
      resource.data &&
      !resource.loading &&
      !resource.refreshing &&
      filters.pageNumber > pageCount(resource.data)
    ) {
      const next = new URLSearchParams(searchParams);
      const page = pageCount(resource.data);
      if (page === 1) next.delete("page");
      else next.set("page", String(page));
      navigate(
        `${location.pathname}${next.size ? `?${next}` : ""}${location.hash}`,
        { replace: true, state: location.state },
      );
    }
  });

  // Edit query param handling
  useEffect(() => {
    const editId = Number(searchParams.get("edit"));
    if (!editId) return;
    let active = true;
    void programsApi
      .get(editId)
      .then((detail) => {
        if (!active) return;
        setEditing({
          ...detail,
          coursesCount: detail.coursesCount ?? detail.courses.length,
        });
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

  const openForm = (program?: Program | ProgramDetail) => {
    if (!program) {
      setEditing("new");
    } else {
      const coursesCount =
        program.coursesCount ??
        ("courses" in program ? program.courses.length : 0);
      setEditing({ ...program, coursesCount });
    }
    setFeedback(null);
  };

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

  const selectProgram = (id: number) => {
    const currentState =
      location.state && typeof location.state === "object"
        ? location.state
        : {};
    navigate(`${coordinatorRoutes.program(id)}${location.search}`, {
      replace: isInspectorOpen,
      state: {
        ...currentState,
        programDirectoryOrigin: isInspectorOpen
          ? currentState.programDirectoryOrigin
          : directoryUrl,
      },
    });
  };

  const closeInspector = () => {
    if (location.state?.programDirectoryOrigin === directoryUrl) {
      navigate(-1);
    } else {
      navigate(directoryUrl, { replace: true, state: location.state });
    }
    requestAnimationFrame(() => {
      const trigger = document.getElementById(
        `program-select-${selectedProgramId}`,
      );
      if (trigger) trigger.focus();
      else
        document
          .querySelector<HTMLInputElement>('[aria-label="Search programs…"]')
          ?.focus();
    });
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
      const targetId = lifecycleAction.program.id;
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
      const nextStatus = completedAction === "archive" ? "Archived" : "Draft";
      if (
        selectedProgramId === targetId &&
        (completedAction === "delete" ||
          (filters.status && filters.status !== nextStatus))
      ) {
        returningToDirectory.current = true;
        navigate(directoryUrl, { replace: true, state: location.state });
      }
      if (completedAction === "delete") {
        queryClient.removeQueries({
          queryKey: coordinatorQueryKeys.programs.detail(targetId),
          exact: true,
        });
      }
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setLifecycleError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const inspector = selectedProgramId ? (
    <ProgramInspector
      programId={selectedProgramId}
      onClose={closeInspector}
      onEdit={openForm}
      onDuplicate={(program) =>
        setDuplicating({
          ...program,
          coursesCount: program.coursesCount ?? program.courses.length,
        })
      }
      onArchive={(program) => setLifecycleAction({ program, type: "archive" })}
      onRestore={(program) => setLifecycleAction({ program, type: "restore" })}
      onDelete={(program) => setLifecycleAction({ program, type: "delete" })}
      onAddCourse={(program) =>
        setCreatingCourseProgram({ id: program.id, name: program.name })
      }
      className={docked ? undefined : "border-none shadow-none rounded-none"}
    />
  ) : (
    <div className="rounded-xl border border-line bg-white p-5">
      <ErrorState error={{ message: "Invalid program identifier." }} />
      <Button variant="secondary" onClick={closeInspector}>
        Back to programs
      </Button>
    </div>
  );

  return (
    <>
      <div className="grid gap-6">
        {/* Page Header */}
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
          <div className="flex items-center gap-3">
            <Button icon={Plus} onClick={() => openForm()}>
              Create program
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
            <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-100 p-3.5 sm:px-5">
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={filters.search}
                  onChange={(e) =>
                    setFilters((current) => ({
                      ...current,
                      search: e.target.value,
                      pageNumber: 1,
                    }))
                  }
                  placeholder="Search programs…"
                  aria-label="Search programs"
                  className="h-11 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 shadow-2xs placeholder:text-slate-400 transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 disabled:cursor-not-allowed disabled:bg-slate-100"
                />
              </div>
              <CoordinatorSelectDropdown<string>
                ariaLabel="Program status"
                value={filters.status}
                disabled={resource.loading}
                onChange={(val) =>
                  setFilters((current) => ({
                    ...current,
                    status: val as ProgramStatus | "",
                    pageNumber: 1,
                  }))
                }
                options={programStatuses}
                size="lg"
                className="w-full sm:w-44 shrink-0"
              />
            </div>

            {/* Program count strip */}
            <div className="flex items-center justify-between border-b border-slate-100/80 bg-slate-50/50 px-5 py-2 text-[11.5px] font-semibold text-slate-500">
              <span>
                {resource.loading || resource.error
                  ? "—"
                  : (resource.data?.totalCount ?? programs.length)}{" "}
                programs · {filters.status || "All statuses"}
              </span>
              <span className="hidden sm:inline text-[11px] text-slate-400 font-normal">
                Click any row to inspect details
              </span>
            </div>
            {selectedProgramId &&
              !resource.loading &&
              !resource.error &&
              !programs.some((program) => program.id === selectedProgramId) && (
                <p
                  className="border-b border-line px-5 py-2 text-xs text-ink-muted"
                  role="status"
                >
                  The selected program is outside this result page. Your filters
                  are unchanged.
                </p>
              )}

            {resource.loading ? (
              <div className="p-6">
                <SkeletonState />
              </div>
            ) : resource.error ? (
              <div className="p-6">
                <ErrorState error={resource.error} onRetry={resource.reload} />
              </div>
            ) : !programs.length ? (
              <div className="py-10">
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
              <ul className="m-0 p-0 divide-y divide-slate-100">
                {programs.map((program) => {
                  const isSelected =
                    selectedProgramId !== null &&
                    Number(program.id) === Number(selectedProgramId) &&
                    isInspectorOpen;

                  let period = "Period not set";
                  if (program.startDate && program.endDate)
                    period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
                  else if (program.startDate)
                    period = `From ${formatDate(program.startDate)}`;
                  else if (program.endDate)
                    period = `Until ${formatDate(program.endDate)}`;

                  const totalGaps =
                    program.classesMissingMentorCount +
                    program.classesMissingScheduleCount;

                  const actionMenuItems = [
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
                  ];

                  const progressPct =
                    program.totalCapacity > 0
                      ? (
                          (program.activeEnrollmentsCount /
                            program.totalCapacity) *
                          100
                        ).toFixed(1)
                      : 0;

                  return (
                    <li
                      key={program.id}
                      onClick={() => selectProgram(program.id)}
                      className={cn(
                        "group relative cursor-pointer px-4 py-3.5 sm:px-5 transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3",
                        isSelected ? "bg-[#eff7fd]" : "hover:bg-slate-50/70",
                      )}
                    >
                      {isSelected && (
                        <span
                          className="absolute inset-y-0 left-0 w-1 bg-brand-600"
                          aria-hidden="true"
                        />
                      )}
                      {/* Left Block */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <ProgramStatusBadge status={program.status} />
                          <button
                            id={`program-select-${program.id}`}
                            type="button"
                            aria-pressed={isSelected}
                            onClick={(event) => {
                              event.stopPropagation();
                              selectProgram(program.id);
                            }}
                            className={cn(
                              "min-w-0 border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                              isSelected ? "text-brand-900" : "text-brand-950",
                            )}
                          >
                            {program.name}
                          </button>
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-medium text-slate-600">
                            {program.coursesCount} courses ·{" "}
                            {program.classesCount} classes
                          </span>
                          <span className="text-slate-300">·</span>
                          {program.classesCount === 0 ? (
                            <span className="text-slate-400 italic">
                              {program.status === "Draft"
                                ? "Planning classes"
                                : "No classes yet"}
                            </span>
                          ) : program.status === "Completed" ||
                            program.status === "Archived" ? (
                            <span className="text-slate-500">
                              Delivery closed
                            </span>
                          ) : totalGaps > 0 ? (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 font-semibold",
                                program.status === "Draft"
                                  ? "text-slate-600"
                                  : "text-amber-800",
                              )}
                            >
                              <span>
                                {program.status === "Draft"
                                  ? "Preparation: "
                                  : ""}
                              </span>
                              <span>
                                {program.classesMissingMentorCount > 0 &&
                                program.classesMissingScheduleCount > 0
                                  ? `${totalGaps} setup gaps`
                                  : program.classesMissingMentorCount > 0
                                    ? `${program.classesMissingMentorCount} ${program.classesMissingMentorCount === 1 ? "class needs mentor review" : "classes need mentor review"}`
                                    : `${program.classesMissingScheduleCount} ${program.classesMissingScheduleCount === 1 ? "class needs schedule" : "classes need schedule"}`}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2
                                size={12}
                                className="text-emerald-600"
                              />
                              <span>No mentor/schedule gaps</span>
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Right Block */}
                      <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0">
                        <div className="flex items-center gap-3">
                          <div className="text-left sm:text-right">
                            <div className="text-[12.5px] font-bold text-brand-950 tabular-nums">
                              {program.activeEnrollmentsCount}{" "}
                              <span className="text-[11px] font-normal text-slate-400">
                                / {program.totalCapacity} seats
                              </span>
                            </div>
                            <div className="h-1 w-16 overflow-hidden rounded-full bg-slate-100 sm:ml-auto mt-1">
                              <div
                                className="h-full rounded-full bg-sky-500 transition-all"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="shrink-0"
                          >
                            <ActionMenu
                              label={`Actions for ${program.name}`}
                              items={actionMenuItems}
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-1 text-[11px] text-slate-500">
                          <CalendarClock size={11} className="text-slate-400" />
                          <span
                            className={cn(
                              program.startDate || program.endDate
                                ? "text-slate-500 font-medium"
                                : "italic text-slate-400",
                            )}
                          >
                            {period}
                          </span>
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
        title="Program overview"
        presentation="sheet"
        hideHeader
        contentClassName="p-0"
      >
        {inspector}
      </Modal>

      {/* Dialogs */}
      <ProgramEditorDialog
        open={editing !== null}
        program={editing === "new" ? null : editing}
        onClose={closeForm}
        onSaved={(saved) => {
          if (editing === "new") {
            selectProgram(saved.id);
          } else if (
            editing &&
            saved.status !== editing.status &&
            filters.status &&
            filters.status !== saved.status
          ) {
            closeInspector();
          }
          setFeedback({
            tone: "success",
            text: editing === "new" ? "Program created." : "Program updated.",
          });
        }}
      />

      {duplicating ? (
        <DuplicateProgramDialog
          open
          sourceProgram={duplicating}
          onClose={() => setDuplicating(null)}
          onDuplicated={(result) => {
            setDuplicating(null);
            selectProgram(result.createdProgramId);
          }}
        />
      ) : null}

      {creatingCourseProgram ? (
        <CourseEditorDialog
          open
          programId={creatingCourseProgram.id}
          programName={creatingCourseProgram.name}
          onClose={() => setCreatingCourseProgram(null)}
          onSaved={() =>
            setFeedback({
              tone: "success",
              text: "Course created in program.",
            })
          }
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
