import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { formatNumber } from "@/shared/i18n/formatting";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import { useInspectorFocusReturn } from "@/features/coordinator/hooks/useInspectorFocusReturn";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Copy,
  FileEdit,
  GraduationCap,
  Layers3,
  Pencil,
  PlayCircle,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Users,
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
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import { AcademicHierarchyStrip } from "@/features/coordinator/components/AcademicHierarchyStrip";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { Button, EmptyState, Modal, Toast } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import Pagination from "@/components/common/Pagination";
import ActionMenu from "@/components/common/ActionMenu";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { programsApi } from "@/features/coordinator/api/programsApi";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import { formatDate } from "@/shared/utils/date";
import type {
  Course,
  DeleteWithContentsResult,
  Program,
  ProgramDetail,
  ProgramListParams,
  ProgramStatus,
} from "@/features/coordinator/types";
import {
  AcademicNotice,
  academicLevel,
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

  // Fetch nested child courses once (cached) so each Program visibly shows the Courses inside it.
  const coursesPreviewResource = useApiResource(
    (signal) => coursesApi.list({ pageNumber: 1, pageSize: 100 }, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.courses.list(["program-cards-preview"]),
    },
  );

  const coursesByProgram = useMemo(() => {
    const map = new Map<number, Course[]>();
    for (const course of pageItems(coursesPreviewResource.data)) {
      const list = map.get(course.programId);
      if (list) list.push(course);
      else map.set(course.programId, [course]);
    }
    return map;
  }, [coursesPreviewResource.data]);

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
      className="min-h-full rounded-none border-none shadow-none"
    />
  ) : (
    <div className="p-6">
      <ErrorState error={{ message: t("academic:programs.invalidId") }} />
      <Button variant="secondary" onClick={closeInspector} className="mt-4">
        {t("academic:programs.back")}
      </Button>
    </div>
  );

  const totalProgramsCount = resource.data?.totalCount ?? programs.length;

  return (
    <>
      <div className="space-y-4">
        {/* 1. Unified Workspace Page Header */}
        <WorkspacePageHeader
          headingId="programs-page-heading"
          busy={resource.loading || resource.refreshing}
          title={t("academic:programs.title")}
          count={
            !resource.loading && !resource.error
              ? totalProgramsCount.toLocaleString()
              : null
          }
          actions={
            <Button
              icon={Plus}
              onClick={() => openForm()}
              className="h-10 shrink-0 rounded-xl px-4"
            >
              {t("academic:programs.create")}
            </Button>
          }
        />

        {/* 1b. Clear 3-tier containment strip: Program ⊃ Course ⊃ Class */}
        <AcademicHierarchyStrip activeTier="programs" />

        {/* 2. Vibrant Squircle Status Filter Pills + Search */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <SectionPillTabs
            ariaLabel={t("academic:programs.filterStatus")}
            disabled={resource.loading}
            active={filters.status}
            onChange={(status) =>
              setFilters((current) => ({
                ...current,
                status: status as ProgramStatus | "",
                pageNumber: 1,
              }))
            }
            items={programStatuses.map((item): SectionPillItem<string> => {
              const iconMap = {
                "": { icon: Layers3, tone: "brand" as const },
                Active: { icon: PlayCircle, tone: "sky" as const },
                Draft: { icon: FileEdit, tone: "amber" as const },
                Completed: { icon: CheckCircle2, tone: "emerald" as const },
                Archived: { icon: Archive, tone: "slate" as const },
              };
              const meta =
                iconMap[item.value as keyof typeof iconMap] ?? iconMap[""];
              return {
                key: item.value,
                label: item.label,
                icon: meta.icon,
                tone: meta.tone,
                count:
                  item.value === filters.status &&
                  !resource.loading &&
                  !resource.refreshing &&
                  !resource.error
                    ? resource.data?.totalCount
                    : null,
              };
            })}
          />

          <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">
            <label className="relative min-w-[200px] flex-1 sm:w-72 sm:flex-none">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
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
                className="h-10 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>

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
              buttonClassName="!h-10 rounded-xl text-sm"
              className="w-full shrink-0 sm:w-44 md:hidden"
            />
          </div>
        </div>

        {/* 3. Full-Width Program List (detail inspector opens as right slide-over drawer) */}
        <div className="min-w-0 space-y-4">
          {selectedProgramId &&
            !resource.loading &&
            !resource.error &&
            !programs.some((program) => program.id === selectedProgramId) && (
              <p
                className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs text-ink-muted"
                role="status"
              >
                {t("academic:programs.outside")}
              </p>
            )}

          {resource.loading ? (
            <SkeletonState rows={6} />
          ) : resource.error ? (
            <div className="rounded-2xl border border-line bg-surface p-6">
              <ErrorState error={resource.error} onRetry={resource.reload} />
            </div>
          ) : !programs.length ? (
            <div className="rounded-2xl border border-line bg-surface p-8">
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
            <div className="flex min-w-0 flex-col gap-4">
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
                    ? Math.min(
                        100,
                        Math.round(
                          (program.activeEnrollmentsCount /
                            program.totalCapacity) *
                            100,
                        ),
                      )
                    : 0;

                const emblemBg =
                  program.status === "Completed"
                    ? "bg-emerald-600"
                    : program.status === "Draft"
                      ? "bg-amber-500"
                      : program.status === "Archived"
                        ? "bg-slate-500"
                        : "bg-brand-600";

                const childCourses = coursesByProgram.get(program.id) ?? [];
                const visibleChildCourses = childCourses.slice(0, 6);
                const remainingCourses = Math.max(
                  0,
                  program.coursesCount - visibleChildCourses.length,
                );
                const canAddCourse =
                  program.status !== "Archived" &&
                  program.status !== "Completed";

                return (
                  <article
                    key={program.id}
                    onClick={() => selectProgram(program.id)}
                    className={cn(
                      "group relative flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-surface p-5 transition-colors",
                      isSelected
                        ? "border-brand-500 ring-1 ring-brand-500/20"
                        : "border-line hover:border-brand-300",
                    )}
                  >
                    {/* Top Band: Program Umbrella Identity + Actions */}
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3.5">
                        <span
                          className={cn(
                            "grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-xs",
                            emblemBg,
                          )}
                          aria-hidden="true"
                        >
                          {program.status === "Completed" ? (
                            <CheckCircle2 className="h-5 w-5" />
                          ) : program.status === "Draft" ? (
                            <FileEdit className="h-5 w-5" />
                          ) : program.status === "Archived" ? (
                            <Archive className="h-5 w-5" />
                          ) : (
                            <Layers3 className="h-5 w-5" />
                          )}
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              id={`program-select-${program.id}`}
                              type="button"
                              data-program-id={program.id}
                              aria-pressed={isSelected}
                              onClick={(event) => {
                                event.stopPropagation();
                                selectProgram(program.id);
                              }}
                              className="min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-base font-bold text-ink transition-colors group-hover:text-brand-700 sm:text-lg"
                              title={program.name}
                            >
                              {program.name}
                            </button>
                            <ProgramStatusBadge status={program.status} />
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <CalendarClock
                                size={13}
                                className="shrink-0 text-ink-subtle"
                                aria-hidden="true"
                              />
                              {period}
                            </span>
                            <span className="text-line-dark" aria-hidden="true">
                              ·
                            </span>
                            <span className="inline-flex items-center gap-1.5 tabular-nums">
                              <Users
                                size={13}
                                className="shrink-0 text-ink-subtle"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-ink">
                                {formatNumber(program.activeEnrollmentsCount)}/
                                {formatNumber(program.totalCapacity)}
                              </span>
                              <span className="text-ink-subtle">
                                ({progressPct}%)
                              </span>
                            </span>
                            <span className="text-line-dark" aria-hidden="true">
                              ·
                            </span>
                            <ProgramReadinessLabel
                              program={program}
                              totalGaps={totalGaps}
                            />
                          </div>
                        </div>
                      </div>

                      <div
                        className="flex shrink-0 items-center gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <ActionMenu
                          label={t("academic:actions.actionsFor", {
                            name: program.name,
                          })}
                          items={actionMenuItems}
                        />
                        <Button
                          size="sm"
                          variant={isSelected ? "primary" : "secondary"}
                          className="h-9"
                          onClick={() => selectProgram(program.id)}
                        >
                          {t("academic:hierarchy.details")}
                        </Button>
                        <Link
                          to={`${routes.courses}?programId=${program.id}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 text-xs font-semibold text-white no-underline transition-colors hover:bg-brand-700"
                        >
                          <span>
                            {t("academic:hierarchy.openCourses")} (
                            {formatNumber(program.coursesCount)})
                          </span>
                          <ArrowRight size={13} aria-hidden="true" />
                        </Link>
                      </div>
                    </div>

                    {/* Nested Tier-2 Courses Container inside this Program */}
                    <div
                      className="mt-4 rounded-xl border border-line/80 bg-surface-muted/40 p-3.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-ink">
                            <BookOpen
                              size={14}
                              className="text-teal-600"
                              aria-hidden="true"
                            />
                            {t("academic:hierarchy.coursesInside")} (
                            {formatNumber(program.coursesCount)})
                          </span>
                          <span className="text-line-dark" aria-hidden="true">
                            ·
                          </span>
                          <Link
                            to={`${routes.classes}?programId=${program.id}`}
                            className="inline-flex items-center gap-1 font-medium text-ink-muted no-underline transition-colors hover:text-brand-700 hover:underline"
                          >
                            <GraduationCap
                              size={14}
                              className="text-emerald-600"
                              aria-hidden="true"
                            />
                            {t("academic:fields.classCount", {
                              count: program.classesCount,
                            })}
                          </Link>
                        </div>

                        {canAddCourse ? (
                          <button
                            type="button"
                            onClick={() =>
                              setCreatingCourseProgram({
                                id: program.id,
                                name: program.name,
                              })
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                          >
                            <Plus size={13} aria-hidden="true" />
                            {t("academic:programs.addCourse")}
                          </button>
                        ) : null}
                      </div>

                      {visibleChildCourses.length > 0 ? (
                        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {visibleChildCourses.map((course) => (
                            <Link
                              key={course.id}
                              to={`${routes.course(course.id)}?programId=${program.id}`}
                              className="group/course flex min-w-0 items-center justify-between gap-2.5 rounded-xl border border-line bg-surface px-3 py-2 no-underline transition-colors hover:border-teal-400/80 hover:bg-surface-hover/50"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-teal-500/12 text-teal-700">
                                  <BookOpen size={14} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-xs font-semibold text-ink group-hover/course:text-brand-700">
                                    {course.name}
                                  </p>
                                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                                    {academicLevel(course.level)} ·{" "}
                                    {t("academic:fields.classCount", {
                                      count: course.classesCount,
                                    })}
                                  </p>
                                </div>
                              </div>
                              <ChevronRight
                                size={14}
                                className="shrink-0 text-ink-subtle transition-transform group-hover/course:translate-x-0.5 group-hover/course:text-brand-700"
                                aria-hidden="true"
                              />
                            </Link>
                          ))}

                          {remainingCourses > 0 ? (
                            <Link
                              to={`${routes.courses}?programId=${program.id}`}
                              className="flex items-center justify-center gap-1 rounded-xl border border-dashed border-line-dark px-3 py-2 text-xs font-semibold text-brand-700 no-underline transition-colors hover:border-brand-400 hover:bg-surface"
                            >
                              {t("academic:hierarchy.moreCourses", {
                                count: remainingCourses,
                              })}
                              <ArrowRight size={13} aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                      ) : (
                        <p className="mt-2 text-xs text-ink-muted">
                          {t("academic:hierarchy.noCoursesYet")}
                        </p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {pageCount(resource.data) > 1 && (
            <div className="rounded-2xl border border-line bg-surface px-5 py-3">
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
      </div>

      <Modal
        open={isInspectorOpen && !dialogOpen}
        onClose={closeInspector}
        title={t("academic:programs.overview")}
        presentation="drawer"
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
