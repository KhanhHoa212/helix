import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { formatNumber } from "@/shared/i18n/formatting";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import { useInspectorFocusReturn } from "@/features/coordinator/hooks/useInspectorFocusReturn";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowUpRight,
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
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import ProgramEditorDialog from "@/features/coordinator/components/ProgramEditorDialog";
import DuplicateProgramDialog from "@/features/coordinator/components/DuplicateProgramDialog";
import DeleteWithContentsDialog from "@/features/coordinator/components/DeleteWithContentsDialog";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import ProgramInspector from "@/features/coordinator/components/ProgramInspector";
import StatusFilterTabs from "@/components/common/StatusFilterTabs";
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
  DeleteWithContentsResult,
  Program,
  ProgramDetail,
  ProgramListParams,
  ProgramStatus,
} from "@/features/coordinator/types";
import {
  AcademicNotice,
  type AcademicFeedback,
} from "@/features/coordinator/utils/academicMessage";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import type { ApiError } from "@/shared/api/apiError";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import { cn } from "@/shared/utils/cn";
import { ProgramStatusBadge } from "@/features/coordinator/components/ProgramStatusBadge";

const getProgramStatuses = () => [
  { value: "", label: translate("academic:programs.all") },
  { value: "Draft", label: translate("academic:status.Draft") },
  { value: "Active", label: translate("academic:status.Active") },
  { value: "Completed", label: translate("academic:status.Completed") },
  { value: "Archived", label: translate("academic:status.Archived") },
];

function ProgramReadinessLabel({
  program,
  totalGaps,
}: {
  program: Program;
  totalGaps: number;
}) {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  if (program.status === "Completed" || program.status === "Archived") {
    return (
      <span className="text-slate-500">{t("academic:readiness.closed")}</span>
    );
  }
  if (program.classesCount === 0) {
    return (
      <span className="text-slate-400 italic">
        {program.status === "Draft"
          ? t("academic:readiness.planning")
          : t("academic:readiness.noClasses")}
      </span>
    );
  }
  if (totalGaps > 0) {
    const text =
      program.classesMissingMentorCount > 0 &&
      program.classesMissingScheduleCount > 0
        ? t("academic:readiness.setupGaps", { count: totalGaps })
        : program.classesMissingMentorCount > 0
          ? t("academic:readiness.mentorReview", {
              count: program.classesMissingMentorCount,
            })
          : t("academic:readiness.scheduleReview", {
              count: program.classesMissingScheduleCount,
            });

    return (
      <Link
        to={`${routes.classes}?programId=${program.id}${program.status === "Draft" ? "" : "&setupIssue=All"}`}
        onClick={(e) => e.stopPropagation()}
        title={t("academic:actions.viewGaps", { text })}
        className={cn(
          "inline-flex items-center gap-1 font-semibold transition-colors hover:underline",
          program.status === "Draft"
            ? "text-slate-600 hover:text-slate-900"
            : "text-amber-800 hover:text-amber-950",
        )}
      >
        <span>
          {program.status === "Draft"
            ? t("academic:readiness.preparationPrefix")
            : ""}
        </span>
        <span>{text}</span>
        <ArrowUpRight size={11} className="shrink-0 opacity-70" />
      </Link>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
      <CheckCircle2 size={12} className="text-emerald-600 shrink-0" />
      <span>{t("academic:readiness.none")}</span>
    </span>
  );
}

export default function ProgramsPage() {
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const canHardDelete = useCanHardDeleteAcademic();
  const canDeleteWithContents = useCanDeleteWithContents();
  const programStatuses = getProgramStatuses();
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
    navigate(`${routes.programs}${params.size ? `?${params}` : ""}`, {
      replace: true,
      state: location.state,
    });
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
  const [deletingWithContents, setDeletingWithContents] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<ApiError | null>(null);
  const [feedback, setFeedback] = useState<AcademicFeedback | null>(null);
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
  const requestFocusReturn = useInspectorFocusReturn(
    selectedProgramId,
    "program",
  );
  const directoryUrl = `${routes.programs}${location.search}`;
  const dialogOpen =
    editing !== null ||
    duplicating !== null ||
    creatingCourseProgram !== null ||
    lifecycleAction !== null;

  useEffect(() => {
    // Router navigation may commit after query invalidation. Never normalize
    // a stale selected route while a lifecycle action is returning to the list.
    if (returningToDirectory.current) {
      if (location.pathname !== routes.programs) return;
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
            text: normalizeApiError(error),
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
    if (returnTo?.startsWith(`${routes.base}/`)) {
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
    navigate(`${routes.program(id)}${location.search}`, {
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
    requestFocusReturn();
    if (location.state?.programDirectoryOrigin === directoryUrl) {
      navigate(-1);
    } else {
      navigate(directoryUrl, { replace: true, state: location.state });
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
      const targetId = lifecycleAction.program.id;
      setLifecycleAction(null);
      setFeedback({
        tone: "success",
        text:
          completedAction === "archive"
            ? { key: "programs.archived" }
            : completedAction === "restore"
              ? { key: "programs.restored" }
              : { key: "programs.deleted" },
      });
      const nextStatus: ProgramStatus =
        completedAction === "archive" ? "Archived" : "Draft";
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
      setLifecycleError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const completeDeleteWithContents = async (
    result: DeleteWithContentsResult,
  ) => {
    const targetId = deletingWithContents?.id ?? result.impact.id;
    setDeletingWithContents(null);
    setFeedback({
      tone: "success",
      text: {
        key: "deleteAll.deleted.program",
        values: { name: result.impact.name },
      },
    });
    if (selectedProgramId === targetId) {
      returningToDirectory.current = true;
      navigate(directoryUrl, { replace: true, state: location.state });
    }
    queryClient.removeQueries({
      queryKey: coordinatorQueryKeys.programs.detail(targetId),
      exact: true,
    });
    await invalidateAcademicOperations(queryClient);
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
      onDeleteWithContents={(program) =>
        setDeletingWithContents({ id: program.id, name: program.name })
      }
      onAddCourse={(program) =>
        setCreatingCourseProgram({ id: program.id, name: program.name })
      }
      className={docked ? undefined : "border-none shadow-none rounded-none"}
    />
  ) : (
    <div className="rounded-xl border border-line bg-white p-5">
      <ErrorState error={{ message: t("academic:programs.invalidId") }} />
      <Button variant="secondary" onClick={closeInspector}>
        {t("academic:programs.back")}
      </Button>
    </div>
  );

  const totalProgramsCount = resource.data?.totalCount ?? programs.length;

  return (
    <>
      <div className="grid gap-4">
        {/* 1. Header Banner (Executive Page Hero Card) */}
        <header
          aria-labelledby="programs-page-heading"
          aria-busy={resource.loading || resource.refreshing}
          className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6 shadow-2xs"
        >
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-brand-700 px-4 py-3 text-white">
              <span className="text-xl font-semibold leading-none tabular-nums sm:text-2xl">
                {!resource.loading && !resource.error
                  ? totalProgramsCount.toLocaleString()
                  : "—"}
              </span>
              <span className="text-xs font-medium">
                {t("academic:programs.title")}
              </span>
            </div>
            <div className="min-w-0">
              <h1
                id="programs-page-heading"
                className="text-xl sm:text-[22px] font-extrabold text-brand-950 tracking-tight"
              >
                {t("academic:programs.title")}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {t("academic:programs.intro")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Button
              icon={Plus}
              onClick={() => openForm()}
              className="h-10 px-4 shrink-0 shadow-sm"
            >
              {t("academic:programs.create")}
            </Button>
          </div>
        </header>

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
            <div
              className={cn(
                "border-b border-slate-100 p-3 sm:px-5",
                isInspectorOpen && docked
                  ? "flex flex-col gap-2.5"
                  : "flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3",
              )}
            >
              {/* Status Filter Tabs */}
              <div className="hidden min-w-0 overflow-x-auto md:block">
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
              </div>

              {/* Search & Status Dropdown */}
              <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">
                <div
                  className={cn(
                    "relative min-w-[180px]",
                    isInspectorOpen && docked
                      ? "flex-1"
                      : "flex-1 sm:w-64 lg:w-72 sm:flex-none",
                  )}
                >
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
                    placeholder={t("academic:programs.searchPlaceholder")}
                    aria-label={t("academic:programs.search")}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 shadow-2xs placeholder:text-slate-400 transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 disabled:cursor-not-allowed disabled:bg-slate-100"
                  />
                </div>

                <CoordinatorSelectDropdown<string>
                  ariaLabel={t("academic:programs.filterStatus")}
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
                  size="md"
                  buttonClassName="!h-10 text-sm"
                  className={cn(
                    "shrink-0 md:hidden",
                    isInspectorOpen && docked ? "w-40" : "w-full sm:w-44",
                  )}
                />
              </div>
            </div>
            {selectedProgramId &&
              !resource.loading &&
              !resource.error &&
              !programs.some((program) => program.id === selectedProgramId) && (
                <p
                  className="border-b border-line px-5 py-2 text-xs text-ink-muted"
                  role="status"
                >
                  {t("academic:programs.outside")}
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
                      ? t("academic:programs.emptyFiltered")
                      : t("academic:programs.empty")
                  }
                  description={
                    hasActiveFilters
                      ? t("academic:programs.filteredHelp")
                      : t("academic:programs.emptyHelp")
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
                        {t("academic:actions.clearFilters")}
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

                  let period = t("academic:period.notSet");
                  if (program.startDate && program.endDate)
                    period = `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`;
                  else if (program.startDate)
                    period = t("academic:period.from", {
                      date: formatDate(program.startDate),
                    });
                  else if (program.endDate)
                    period = t("academic:period.until", {
                      date: formatDate(program.endDate),
                    });

                  const totalGaps =
                    program.classesMissingMentorCount +
                    program.classesMissingScheduleCount;

                  const actionMenuItems = [
                    ...(program.status !== "Archived"
                      ? [
                          {
                            label: t("academic:programs.edit"),
                            icon: Pencil,
                            onSelect: () => openForm(program),
                          },
                        ]
                      : []),
                    {
                      label: t("academic:programs.duplicate"),
                      icon: Copy,
                      onSelect: () => setDuplicating(program),
                    },
                    ...(program.status !== "Archived"
                      ? [
                          {
                            label: t("academic:programs.archive"),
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
                            label: t("academic:programs.restore"),
                            icon: RotateCcw,
                            onSelect: () =>
                              setLifecycleAction({
                                program,
                                type: "restore",
                              }),
                          },
                        ]),
                    ...(canHardDelete && program.coursesCount === 0
                      ? [
                          {
                            label: t("academic:actions.delete"),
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
                    ...(offersDeleteWithContents(
                      canDeleteWithContents,
                      canHardDelete,
                      program.coursesCount > 0,
                    )
                      ? [
                          {
                            label: t("academic:deleteAll.menu.program"),
                            icon: Trash2,
                            tone: "danger" as const,
                            onSelect: () =>
                              setDeletingWithContents({
                                id: program.id,
                                name: program.name,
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
                        "group relative cursor-pointer px-4 py-3.5 sm:px-5 transition-all",
                        isSelected ? "bg-[#eff7fd]" : "hover:bg-slate-50/70",
                      )}
                    >
                      {isSelected && (
                        <span
                          className="absolute inset-y-0 left-0 w-1 bg-brand-600"
                          aria-hidden="true"
                        />
                      )}
                      {!isInspectorOpen ? (
                        <>
                          {/* Desktop xl+: 4 structured columns */}
                          <div className="hidden xl:grid xl:grid-cols-[minmax(230px,1.8fr)_minmax(150px,1fr)_minmax(190px,1.2fr)_minmax(120px,0.8fr)_auto] xl:items-center xl:gap-4 w-full">
                            {/* Col 1: Identity */}
                            <div className="flex items-center gap-2 min-w-0 pr-2">
                              <ProgramStatusBadge status={program.status} />
                              <button
                                id={`program-select-${program.id}`}
                                type="button"
                                data-program-id={program.id}
                                aria-pressed={isSelected}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectProgram(program.id);
                                }}
                                className={cn(
                                  "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                  isSelected
                                    ? "text-brand-900"
                                    : "text-brand-950",
                                )}
                                title={program.name}
                              >
                                {program.name}
                              </button>
                            </div>

                            {/* Col 2: Period */}
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <CalendarClock
                                size={13}
                                className="text-slate-400 shrink-0"
                              />
                              <span
                                className={cn(
                                  program.startDate || program.endDate
                                    ? "text-slate-700 font-medium"
                                    : "text-slate-400 font-normal",
                                )}
                              >
                                {period}
                              </span>
                            </div>

                            {/* Col 3: Scale & Readiness */}
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <div className="text-xs font-medium text-slate-600">
                                {t("academic:programs.structure", {
                                  courses: program.coursesCount,
                                  classes: program.classesCount,
                                })}
                              </div>
                              <div className="text-xs">
                                <ProgramReadinessLabel
                                  program={program}
                                  totalGaps={totalGaps}
                                />
                              </div>
                            </div>

                            {/* Col 4: Capacity */}
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="text-xs font-semibold text-slate-700 tabular-nums">
                                {formatNumber(program.activeEnrollmentsCount)}{" "}
                                <span className="text-[11px] font-normal text-slate-400">
                                  / {formatNumber(program.totalCapacity)}{" "}
                                  {t("academic:fields.seats")}
                                </span>
                              </div>
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-sky-500 transition-all"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                            </div>

                            {/* Col 5: Action Menu */}
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="shrink-0 flex justify-end"
                            >
                              <ActionMenu
                                label={t("academic:actions.actionsFor", {
                                  name: program.name,
                                })}
                                items={actionMenuItems}
                              />
                            </div>
                          </div>

                          {/* Mobile/Tablet (< xl): Compact 2-block */}
                          <div className="xl:hidden w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <ProgramStatusBadge status={program.status} />
                                <button
                                  type="button"
                                  data-program-id={program.id}
                                  aria-pressed={isSelected}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    selectProgram(program.id);
                                  }}
                                  className={cn(
                                    "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                    isSelected
                                      ? "text-brand-900"
                                      : "text-brand-950",
                                  )}
                                  title={program.name}
                                >
                                  {program.name}
                                </button>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                <span className="font-medium text-slate-600">
                                  {t("academic:programs.structure", {
                                    courses: program.coursesCount,
                                    classes: program.classesCount,
                                  })}
                                </span>
                                <span className="text-slate-300">·</span>
                                <ProgramReadinessLabel
                                  program={program}
                                  totalGaps={totalGaps}
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                              <div className="flex flex-col sm:items-end gap-1">
                                <div className="flex items-center gap-1.5 text-[11.5px]">
                                  <CalendarClock
                                    size={12}
                                    className="text-slate-400 shrink-0"
                                  />
                                  <span
                                    className={cn(
                                      program.startDate || program.endDate
                                        ? "text-slate-700 font-medium"
                                        : "text-slate-400 font-normal",
                                    )}
                                  >
                                    {period}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[11.5px] font-semibold text-slate-700 tabular-nums">
                                    {formatNumber(
                                      program.activeEnrollmentsCount,
                                    )}{" "}
                                    <span className="text-[11px] font-normal text-slate-400">
                                      / {formatNumber(program.totalCapacity)}{" "}
                                      {t("academic:fields.seats")}
                                    </span>
                                  </span>
                                  <div className="h-1 w-14 overflow-hidden rounded-full bg-slate-100">
                                    <div
                                      className="h-full rounded-full bg-sky-500 transition-all"
                                      style={{ width: `${progressPct}%` }}
                                    />
                                  </div>
                                </div>
                              </div>
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0"
                              >
                                <ActionMenu
                                  label={t("academic:actions.actionsFor", {
                                    name: program.name,
                                  })}
                                  items={actionMenuItems}
                                />
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        /* When Inspector is open: Always compact 2-block */
                        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <ProgramStatusBadge status={program.status} />
                              <button
                                type="button"
                                data-program-id={program.id}
                                aria-pressed={isSelected}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectProgram(program.id);
                                }}
                                className={cn(
                                  "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                  isSelected
                                    ? "text-brand-900"
                                    : "text-brand-950",
                                )}
                                title={program.name}
                              >
                                {program.name}
                              </button>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <span className="font-medium text-slate-600">
                                {t("academic:programs.structure", {
                                  courses: program.coursesCount,
                                  classes: program.classesCount,
                                })}
                              </span>
                              <span className="text-slate-300">·</span>
                              <ProgramReadinessLabel
                                program={program}
                                totalGaps={totalGaps}
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                            <div className="flex flex-col sm:items-end gap-1">
                              <div className="flex items-center gap-1.5 text-[11.5px]">
                                <CalendarClock
                                  size={12}
                                  className="text-slate-400 shrink-0"
                                />
                                <span
                                  className={cn(
                                    program.startDate || program.endDate
                                      ? "text-slate-700 font-medium"
                                      : "text-slate-400 font-normal",
                                  )}
                                >
                                  {period}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[11.5px] font-semibold text-slate-700 tabular-nums">
                                  {formatNumber(program.activeEnrollmentsCount)}{" "}
                                  <span className="text-[11px] font-normal text-slate-400">
                                    / {formatNumber(program.totalCapacity)}{" "}
                                    {t("academic:fields.seats")}
                                  </span>
                                </span>
                                <div className="h-1 w-14 overflow-hidden rounded-full bg-slate-100">
                                  <div
                                    className="h-full rounded-full bg-sky-500 transition-all"
                                    style={{ width: `${progressPct}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="shrink-0"
                            >
                              <ActionMenu
                                label={t("academic:actions.actionsFor", {
                                  name: program.name,
                                })}
                                items={actionMenuItems}
                              />
                            </div>
                          </div>
                        </div>
                      )}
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
        title={t("academic:programs.overview")}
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
            text:
              editing === "new"
                ? { key: "programs.created" }
                : { key: "programs.updated" },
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
              text: { key: "programs.courseCreated" },
            })
          }
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(lifecycleAction)}
        title={
          lifecycleAction?.type === "archive"
            ? t("academic:programs.archiveTitle")
            : lifecycleAction?.type === "restore"
              ? t("academic:programs.restoreTitle")
              : t("academic:programs.deleteTitle")
        }
        description={
          lifecycleAction?.type === "archive"
            ? t("academic:programs.archiveHelp")
            : lifecycleAction?.type === "restore"
              ? t("academic:programs.restoreHelp")
              : t("academic:programs.deleteHelp")
        }
        confirmLabel={
          lifecycleAction?.type === "archive"
            ? t("academic:programs.archive")
            : lifecycleAction?.type === "restore"
              ? t("academic:programs.restore")
              : t("academic:actions.delete")
        }
        tone={lifecycleAction?.type === "restore" ? "primary" : "danger"}
        busy={busy}
        error={lifecycleError ? getErrorMessage(lifecycleError) : null}
        onCancel={() => {
          setLifecycleAction(null);
          setLifecycleError(null);
        }}
        onConfirm={applyLifecycleAction}
      />

      {deletingWithContents ? (
        <DeleteWithContentsDialog
          open
          kind="Program"
          record={deletingWithContents}
          onClose={() => setDeletingWithContents(null)}
          onDeleted={completeDeleteWithContents}
        />
      ) : null}

      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <AcademicNotice message={feedback.text} />
        </Toast>
      ) : null}
    </>
  );
}
