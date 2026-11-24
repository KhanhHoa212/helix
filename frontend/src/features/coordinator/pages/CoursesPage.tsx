import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { academicLevel } from "@/features/coordinator/utils/academicMessage";
import { formatPercent, formatNumber } from "@/shared/i18n/formatting";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import { useInspectorFocusReturn } from "@/features/coordinator/hooks/useInspectorFocusReturn";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Folder,
  Trash2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
} from "lucide-react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import CourseInspector from "@/features/coordinator/components/CourseInspector";
import { courseReadiness } from "@/features/coordinator/components/courseReadiness";
import CourseEditorDialog from "@/features/coordinator/components/CourseEditorDialog";
import DuplicateCourseDialog from "@/features/coordinator/components/DuplicateCourseDialog";
import DeleteWithContentsDialog from "@/features/coordinator/components/DeleteWithContentsDialog";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import {
  CoordinatorSelectDropdown,
  type DropdownOption,
} from "@/features/coordinator/components/CoordinatorSelectDropdown";
import { Button, EmptyState, Modal, StatusBadge, Toast } from "@/components/ui";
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
  DeleteWithContentsResult,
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

type CourseFormSource = Pick<
  Course,
  "id" | "programId" | "name" | "level" | "goal" | "description"
>;

type CourseLifecycleAction = {
  course: Course;
  type: "archive" | "restore" | "delete";
};

const getCourseStatuses = () => [
  { value: "", label: translate("academic:courses.all") },
  { value: "Active", label: translate("academic:status.Active") },
  { value: "Archived", label: translate("academic:status.Archived") },
];

const getCourseLevelOptions = (): DropdownOption<CourseLevel | "">[] => [
  { value: "", label: translate("academic:courses.allLevels") },
  { value: "Beginner", label: translate("academic:level.Beginner") },
  { value: "Elementary", label: translate("academic:level.Elementary") },
  { value: "Intermediate", label: translate("academic:level.Intermediate") },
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
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const canHardDelete = useCanHardDeleteAcademic();
  const canDeleteWithContents = useCanDeleteWithContents();
  const courseStatuses = getCourseStatuses();
  const courseLevelOptions = getCourseLevelOptions();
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
  const directoryUrl = routes.courses + workspaceSearch;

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
    navigate(`${routes.courses}${params.size ? `?${params}` : ""}`, {
      replace: true,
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
  const [deletingWithContents, setDeletingWithContents] = useState<{
    id: number;
    name: string;
  } | null>(null);
  const [creatingClassCourse, setCreatingClassCourse] = useState<{
    id: number;
    name: string;
    programId: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lifecycleError, setLifecycleError] = useState<ApiError | null>(null);
  const [feedback, setFeedback] = useState<AcademicFeedback | null>(null);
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
  const requestFocusReturn = useInspectorFocusReturn(
    selectedCourseId,
    "course",
  );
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
    deletingWithContents !== null ||
    lifecycleAction !== null;

  const selectCourse = (id: number) => {
    const currentState =
      location.state && typeof location.state === "object"
        ? location.state
        : {};
    navigate(`${routes.course(id)}${workspaceSearch}`, {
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
    requestFocusReturn();
    if (location.state?.courseDirectoryOrigin === directoryUrl) navigate(-1);
    else navigate(directoryUrl, { replace: true, state: location.state });
  };

  useEffect(() => {
    if (returningToDirectory.current) {
      if (location.pathname !== routes.courses) return;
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
        { replace: true, state: location.state },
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
            text: normalizeApiError(error),
          });
      });
    return () => {
      active = false;
    };
  }, [searchParams]);

  const closeForm = () => {
    setEditing(null);
    const returnTo = searchParams.get("returnTo");
    if (returnTo?.startsWith(`${routes.base}/`)) {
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
            ? { key: "courses.archived" }
            : completedAction === "restore"
              ? { key: "courses.restored" }
              : { key: "courses.deleted" },
      });
      const nextStatus: CourseStatus =
        completedAction === "archive" ? "Archived" : "Active";
      if (
        selectedCourseId === targetId &&
        (completedAction === "delete" ||
          (filters.status && filters.status !== nextStatus))
      ) {
        returningToDirectory.current = true;
        navigate(directoryUrl, { replace: true, state: location.state });
      }
      if (completedAction === "delete") {
        pendingDeletedCourse.current = targetId;
        return;
      }
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setLifecycleError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const completeDeleteWithContents = (result: DeleteWithContentsResult) => {
    const targetId = deletingWithContents?.id ?? result.impact.id;
    setDeletingWithContents(null);
    setFeedback({
      tone: "success",
      text: {
        key: "deleteAll.deleted.course",
        values: { name: result.impact.name },
      },
    });
    if (selectedCourseId === targetId) {
      returningToDirectory.current = true;
      navigate(directoryUrl, { replace: true, state: location.state });
    }
    // Like the plain delete: the effect above drops the deleted course's cache once its inspector has unmounted,
    // then refreshes the academic lists.
    pendingDeletedCourse.current = targetId;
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
      onDeleteWithContents={(course) =>
        setDeletingWithContents({ id: course.id, name: course.name })
      }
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
      <ErrorState error={{ message: t("academic:courses.invalidId") }} />
      <Button variant="secondary" onClick={closeInspector}>
        {t("academic:courses.back")}
      </Button>
    </div>
  );

  const totalCoursesCount = resource.data?.totalCount ?? courses.length;

  return (
    <>
      <div className="grid gap-4">
        <WorkspaceBackLink />
        {/* 1. Header Banner (Executive Page Hero Card) */}
        <header
          aria-labelledby="courses-page-heading"
          aria-busy={resource.loading || resource.refreshing}
          className="flex min-w-0 flex-col gap-4 rounded-2xl border border-line bg-surface p-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-6 shadow-2xs"
        >
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex min-w-20 shrink-0 flex-col items-center justify-center gap-1 rounded-xl bg-brand-700 px-4 py-3 text-white">
              <span className="text-xl font-semibold leading-none tabular-nums sm:text-2xl">
                {!resource.loading && !resource.error
                  ? totalCoursesCount.toLocaleString()
                  : "—"}
              </span>
              <span className="text-xs font-medium">
                {t("academic:courses.title")}
              </span>
            </div>
            <div className="min-w-0">
              <h1
                id="courses-page-heading"
                className="text-xl sm:text-[22px] font-extrabold text-brand-950 tracking-tight"
              >
                {t("academic:courses.title")}
              </h1>
              <p className="mt-1 text-sm text-ink-muted">
                {t("academic:courses.intro")}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <Button
              icon={Plus}
              onClick={() => openForm()}
              className="h-10 px-4 shrink-0 shadow-sm"
            >
              {t("academic:courses.create")}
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
              <div className="min-w-0 overflow-x-auto">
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

              {/* Search & Specific Filters: Program + Level */}
              <div className="flex flex-wrap items-center gap-2.5 xl:justify-end">
                <div
                  className={cn(
                    "relative min-w-[180px]",
                    isInspectorOpen && docked
                      ? "flex-1 min-w-[200px]"
                      : "flex-1 sm:w-60 lg:w-64 sm:flex-none",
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
                      setFilters((c) => ({
                        ...c,
                        search: e.target.value,
                        pageNumber: 1,
                      }))
                    }
                    placeholder={t("academic:courses.searchPlaceholder")}
                    aria-label={t("academic:courses.search")}
                    className="h-10 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm text-slate-800 shadow-2xs placeholder:text-slate-400 transition-colors focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 disabled:cursor-not-allowed disabled:bg-slate-100"
                  />
                </div>

                <CoordinatorSelectDropdown<string>
                  ariaLabel={t("academic:courses.filterProgram")}
                  disabled={
                    programResource.loading || Boolean(programResource.error)
                  }
                  value={filters.programId ? String(filters.programId) : ""}
                  onChange={(val) => {
                    setFilters((c) => ({
                      ...c,
                      programId: val ? Number(val) : undefined,
                      pageNumber: 1,
                    }));
                  }}
                  options={[
                    {
                      value: "",
                      label: programResource.loading
                        ? t("academic:fields.loadingPrograms")
                        : programResource.error
                          ? t("academic:fields.programsUnavailable")
                          : t("academic:programs.all"),
                    },
                    ...(filters.programId &&
                    !(programResource.data ?? []).some(
                      (p) => p.id === filters.programId,
                    )
                      ? [
                          {
                            value: String(filters.programId),
                            label: t("academic:fields.programNumber", {
                              id: filters.programId,
                            }),
                          },
                        ]
                      : []),
                    ...(programResource.data ?? []).map((p) => ({
                      value: String(p.id),
                      label: p.name,
                    })),
                  ]}
                  size="md"
                  buttonClassName="!h-10 text-sm"
                  className={cn(
                    "shrink-0 min-w-0",
                    isInspectorOpen && docked ? "w-48" : "w-full sm:w-48",
                  )}
                />

                <CoordinatorSelectDropdown<CourseLevel | "">
                  ariaLabel={t("academic:courses.filterLevel")}
                  value={filters.level}
                  onChange={(val) =>
                    setFilters((c) => ({
                      ...c,
                      level: val,
                      pageNumber: 1,
                    }))
                  }
                  options={courseLevelOptions}
                  size="md"
                  buttonClassName="!h-10 text-sm"
                  className={cn(
                    "shrink-0 min-w-0",
                    isInspectorOpen && docked ? "w-40" : "w-full sm:w-44",
                  )}
                />
              </div>
            </div>

            {programResource.error && (
              <div role="alert" className="px-5 py-2 text-xs text-red-700">
                {t("academic:courses.programFiltersError")}{" "}
                <button
                  type="button"
                  onClick={programResource.reload}
                  className="underline"
                >
                  {t("academic:actions.retry")}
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
                  {t("academic:courses.outside")}
                </p>
              )}
            {/* List Body */}
            {invalidProgramScope ? (
              <div className="p-5">
                <ErrorState
                  error={{
                    message: t("academic:courses.invalidProgramId"),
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
                  {t("academic:courses.clearProgram")}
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
                      ? t("academic:courses.emptyFiltered")
                      : t("academic:courses.empty")
                  }
                  description={
                    hasActiveFilters
                      ? t("academic:courses.filteredHelp")
                      : t("academic:courses.emptyHelp")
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
                        {t("academic:actions.clearFilters")}
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              <ul
                className="divide-y divide-slate-100"
                role="list"
                aria-label={t("academic:courses.list")}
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
                            label: t("academic:courses.edit"),
                            icon: Pencil,
                            onSelect: () => openForm(course),
                          },
                        ]
                      : []),
                    {
                      label: t("academic:courses.duplicate"),
                      icon: Copy,
                      onSelect: () => setDuplicating(course),
                    },
                    ...(course.status !== "Archived"
                      ? [
                          {
                            label: t("academic:courses.archive"),
                            icon: Archive,
                            tone: "danger" as const,
                            divider: true,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "archive" }),
                          },
                        ]
                      : [
                          {
                            label: t("academic:courses.restore"),
                            disabled:
                              course.programStatus === "Completed" ||
                              course.programStatus === "Archived",
                            icon: RotateCcw,
                            divider: true,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "restore" }),
                          },
                        ]),
                    ...(canHardDelete && course.classesCount === 0
                      ? [
                          {
                            label: t("academic:actions.delete"),
                            icon: Trash2,
                            tone: "danger" as const,
                            onSelect: () =>
                              setLifecycleAction({ course, type: "delete" }),
                          },
                        ]
                      : []),
                    ...(offersDeleteWithContents(
                      canDeleteWithContents,
                      canHardDelete,
                      course.classesCount > 0,
                    )
                      ? [
                          {
                            label: t("academic:deleteAll.menu.course"),
                            icon: Trash2,
                            tone: "danger" as const,
                            onSelect: () =>
                              setDeletingWithContents({
                                id: course.id,
                                name: course.name,
                              }),
                          },
                        ]
                      : []),
                  ];

                  return (
                    <li
                      key={course.id}
                      onClick={() => selectCourse(course.id)}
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
                          <div className="hidden xl:grid xl:grid-cols-[minmax(230px,1.8fr)_minmax(150px,1.1fr)_minmax(190px,1.2fr)_minmax(120px,0.8fr)_auto] xl:items-center xl:gap-4 w-full">
                            {/* Col 1: Course Identity */}
                            <div className="flex items-center gap-2 min-w-0 pr-2">
                              {course.status !== "Active" && (
                                <span className="shrink-0 whitespace-nowrap">
                                  <StatusBadge status={course.status} />
                                </span>
                              )}
                              <button
                                id={`course-select-${course.id}`}
                                type="button"
                                data-course-id={course.id}
                                aria-pressed={isSelected}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectCourse(course.id);
                                }}
                                className={cn(
                                  "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                  isSelected
                                    ? "text-brand-900"
                                    : "text-brand-950",
                                )}
                                title={course.name}
                              >
                                {course.name}
                              </button>
                              <span className="shrink-0 rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                                {academicLevel(course.level)}
                              </span>
                            </div>

                            {/* Col 2: Program Name */}
                            <div className="min-w-0">
                              {course.programName ? (
                                <div
                                  className="flex items-center gap-1.5 text-xs text-slate-600 truncate"
                                  title={course.programName}
                                >
                                  <Folder
                                    size={13}
                                    className="text-slate-400 shrink-0"
                                  />
                                  <span className="font-medium text-slate-700 truncate">
                                    {course.programName}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-xs text-slate-400 italic">
                                  {t("academic:courses.noProgram")}
                                </span>
                              )}
                            </div>

                            {/* Col 3: Classes & Readiness */}
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <div className="text-xs font-medium text-slate-600">
                                {t("academic:fields.classCount", {
                                  count: course.classesCount,
                                })}
                              </div>
                              <div className="text-xs">
                                {readiness.hasGaps ? (
                                  <Link
                                    to={`${routes.classes}?courseId=${course.id}${readiness.preparing ? "" : "&setupIssue=All"}`}
                                    onClick={(e) => e.stopPropagation()}
                                    title={
                                      readiness.preparing
                                        ? t(
                                            "academic:courses.reviewPreparation",
                                          )
                                        : t("academic:courses.reviewSetup")
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:text-amber-950 hover:underline transition-colors truncate"
                                  >
                                    <span className="truncate">
                                      {readiness.text}
                                    </span>
                                    <ArrowUpRight
                                      size={11}
                                      className="shrink-0 opacity-70"
                                    />
                                  </Link>
                                ) : (
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 font-medium",
                                      readiness.closed || readiness.preparing
                                        ? "text-slate-500"
                                        : "text-slate-600",
                                    )}
                                  >
                                    {!readiness.closed &&
                                      course.operationalClassesCount > 0 && (
                                        <CheckCircle2
                                          size={12}
                                          className="text-emerald-600 shrink-0"
                                        />
                                      )}
                                    <span className="truncate">
                                      {readiness.text}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Col 4: Capacity */}
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="text-xs font-semibold text-slate-700 tabular-nums">
                                {formatNumber(course.activeEnrollmentsCount)}{" "}
                                <span className="text-[11px] font-normal text-slate-400">
                                  / {course.totalCapacity || "—"}{" "}
                                  {t("academic:fields.seats")}
                                </span>
                              </div>
                              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                                <div
                                  className="h-full rounded-full bg-sky-500 transition-all"
                                  style={{
                                    width: `${formatPercent(progressPct / 100)}`,
                                  }}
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
                                  name: course.name,
                                })}
                                items={actionMenuItems}
                                size="sm"
                              />
                            </div>
                          </div>

                          {/* Mobile/Tablet (< xl): Compact 2-block */}
                          <div className="xl:hidden w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 min-w-0">
                                <button
                                  type="button"
                                  data-course-id={course.id}
                                  aria-pressed={isSelected}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    selectCourse(course.id);
                                  }}
                                  className={cn(
                                    "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                    isSelected
                                      ? "text-brand-900"
                                      : "text-brand-950",
                                  )}
                                  title={course.name}
                                >
                                  {course.name}
                                </button>
                                {course.status !== "Active" && (
                                  <span className="shrink-0 whitespace-nowrap">
                                    <StatusBadge status={course.status} />
                                  </span>
                                )}
                                <span className="shrink-0 rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                                  {academicLevel(course.level)}
                                </span>
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                {course.programName && (
                                  <>
                                    <span
                                      className="font-medium text-slate-600 truncate max-w-[200px]"
                                      title={course.programName}
                                    >
                                      {course.programName}
                                    </span>
                                    <span className="text-slate-300">·</span>
                                  </>
                                )}
                                <span className="font-medium text-slate-600">
                                  {t("academic:fields.classCount", {
                                    count: course.classesCount,
                                  })}
                                </span>
                                <span className="text-slate-300">·</span>
                                {readiness.hasGaps ? (
                                  <Link
                                    to={`${routes.classes}?courseId=${course.id}${readiness.preparing ? "" : "&setupIssue=All"}`}
                                    onClick={(e) => e.stopPropagation()}
                                    title={
                                      readiness.preparing
                                        ? t(
                                            "academic:courses.reviewPreparation",
                                          )
                                        : t("academic:courses.reviewSetup")
                                    }
                                    className="inline-flex items-center gap-1 font-semibold text-amber-800 hover:text-amber-950 hover:underline transition-colors truncate"
                                  >
                                    <span className="truncate">
                                      {readiness.text}
                                    </span>
                                    <ArrowUpRight
                                      size={11}
                                      className="shrink-0 opacity-70"
                                    />
                                  </Link>
                                ) : (
                                  <span
                                    className={cn(
                                      "inline-flex items-center gap-1 font-medium",
                                      readiness.closed || readiness.preparing
                                        ? "text-slate-500"
                                        : "text-slate-600",
                                    )}
                                  >
                                    {!readiness.closed &&
                                      course.operationalClassesCount > 0 && (
                                        <CheckCircle2
                                          size={12}
                                          className="text-emerald-600"
                                        />
                                      )}
                                    {readiness.text}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center justify-between sm:justify-end gap-3">
                              <div className="text-left sm:text-right">
                                <div className="text-[12.5px] font-bold text-brand-950 tabular-nums">
                                  {formatNumber(course.activeEnrollmentsCount)}{" "}
                                  <span className="text-[11px] font-normal text-slate-400">
                                    / {course.totalCapacity || "—"}{" "}
                                    {t("academic:fields.seats")}
                                  </span>
                                </div>
                                {course.totalCapacity > 0 ? (
                                  <div className="text-[11px] font-medium text-slate-400 tabular-nums">
                                    {t("academic:courses.capacityUsed", {
                                      percent: formatPercent(progressPct / 100),
                                    })}
                                  </div>
                                ) : (
                                  <div className="text-[11px] text-slate-400">
                                    {t("academic:courses.noCapacity")}
                                  </div>
                                )}
                              </div>

                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="shrink-0"
                              >
                                <ActionMenu
                                  label={t("academic:actions.actionsFor", {
                                    name: course.name,
                                  })}
                                  items={actionMenuItems}
                                  size="sm"
                                />
                              </div>
                            </div>
                          </div>
                        </>
                      ) : (
                        /* Inspector Open: Always compact 2-block */
                        <div className="w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <button
                                type="button"
                                data-course-id={course.id}
                                aria-pressed={isSelected}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectCourse(course.id);
                                }}
                                className={cn(
                                  "min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left text-[14.5px] font-bold leading-snug transition-colors hover:underline focus-visible:outline focus-visible:outline-brand-600",
                                  isSelected
                                    ? "text-brand-900"
                                    : "text-brand-950",
                                )}
                                title={course.name}
                              >
                                {course.name}
                              </button>
                              {course.status !== "Active" && (
                                <span className="shrink-0 whitespace-nowrap">
                                  <StatusBadge status={course.status} />
                                </span>
                              )}
                              <span className="shrink-0 rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[10.5px] font-semibold text-slate-600">
                                {academicLevel(course.level)}
                              </span>
                            </div>

                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              {course.programName && (
                                <>
                                  <span
                                    className="font-medium text-slate-600 truncate max-w-[180px]"
                                    title={course.programName}
                                  >
                                    {course.programName}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                </>
                              )}
                              <span className="font-medium text-slate-600">
                                {t("academic:fields.classCount", {
                                  count: course.classesCount,
                                })}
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

                          <div className="flex shrink-0 items-center justify-between sm:justify-end gap-3">
                            <div className="text-left sm:text-right">
                              <div className="text-[12.5px] font-bold text-brand-950 tabular-nums">
                                {formatNumber(course.activeEnrollmentsCount)}{" "}
                                <span className="text-[11px] font-normal text-slate-400">
                                  / {course.totalCapacity || "—"}
                                </span>
                              </div>
                              {course.totalCapacity > 0 && (
                                <div className="text-[11px] font-medium text-slate-400 tabular-nums">
                                  {formatPercent(progressPct / 100)}
                                </div>
                              )}
                            </div>

                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="shrink-0"
                            >
                              <ActionMenu
                                label={t("academic:actions.actionsFor", {
                                  name: course.name,
                                })}
                                items={actionMenuItems}
                                size="sm"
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
        title={t("academic:courses.overview")}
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
            text:
              editing === "new"
                ? { key: "courses.created" }
                : { key: "courses.updated" },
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
              text: { key: "courses.classCreated" },
            });
            const params = new URLSearchParams({
              courseId: String(saved.courseId),
              programId: String(creatingClassCourse.programId),
            });
            navigate(`${routes.classSetup(saved.id)}?${params}`, {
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
            ? t("academic:courses.archiveTitle")
            : lifecycleAction?.type === "restore"
              ? t("academic:courses.restoreTitle")
              : t("academic:courses.deleteTitle")
        }
        description={
          lifecycleAction?.type === "archive"
            ? t("academic:courses.archiveHelp")
            : lifecycleAction?.type === "restore"
              ? t("academic:courses.restoreHelp")
              : t("academic:courses.deleteHelp")
        }
        confirmLabel={
          lifecycleAction?.type === "archive"
            ? t("academic:courses.archive")
            : lifecycleAction?.type === "restore"
              ? t("academic:courses.restore")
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
          kind="Course"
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
