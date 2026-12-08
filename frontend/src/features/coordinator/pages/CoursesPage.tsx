import { useCanHardDeleteAcademic } from "@/features/coordinator/hooks/useCanHardDeleteAcademic";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { academicLevel } from "@/features/coordinator/utils/academicMessage";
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
  CheckCircle2,
  ChevronRight,
  Copy,
  GraduationCap,
  Layers3,
  PlayCircle,
  Trash2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Users,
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
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import { WorkspacePageHeader } from "@/components/common/WorkspacePageHeader";
import { AcademicHierarchyStrip } from "@/features/coordinator/components/AcademicHierarchyStrip";
import { cn } from "@/shared/utils/cn";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import ActionMenu from "@/components/common/ActionMenu";
import Pagination from "@/components/common/Pagination";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import { coursesApi } from "@/features/coordinator/api/coursesApi";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { useProgramOptions } from "@/features/coordinator/hooks/useProgramOptions";
import { WorkspaceBackLink } from "@/features/coordinator/components/AcademicNavigation";
import {
  pageCount,
  pageItems,
  useApiResource,
} from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { DEFAULT_PAGE_SIZE } from "@/shared/constants/pagination";
import type {
  ClassRecord,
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

  // Fetch nested child classes once (cached) so each Course card visibly shows the Classes inside it.
  const classesPreviewResource = useApiResource(
    (signal) =>
      classesApi.list(
        {
          pageNumber: 1,
          pageSize: 100,
          programId: filters.programId,
        },
        { signal },
      ),
    [filters.programId],
    {
      enabled: !invalidProgramScope,
      queryKey: coordinatorQueryKeys.classes.list([
        "course-cards-preview",
        filters.programId ?? "all",
      ]),
    },
  );

  const classesByCourse = useMemo(() => {
    const map = new Map<number, ClassRecord[]>();
    for (const cls of pageItems(classesPreviewResource.data)) {
      const list = map.get(cls.courseId);
      if (list) list.push(cls);
      else map.set(cls.courseId, [cls]);
    }
    return map;
  }, [classesPreviewResource.data]);

  const scopedProgram = filters.programId
    ? {
        id: filters.programId,
        name:
          (programResource.data ?? []).find((p) => p.id === filters.programId)
            ?.name ??
          courses.find((c) => c.programId === filters.programId)?.programName ??
          t("academic:fields.programNumber", { id: filters.programId }),
      }
    : null;

  const groupedByProgram = useMemo(() => {
    const groups: Array<{
      programId: number;
      programName: string;
      courses: Course[];
    }> = [];
    const indexMap = new Map<number, number>();
    for (const course of courses) {
      const existingIdx = indexMap.get(course.programId);
      if (existingIdx !== undefined) {
        groups[existingIdx].courses.push(course);
      } else {
        indexMap.set(course.programId, groups.length);
        groups.push({
          programId: course.programId,
          programName: course.programName || t("academic:courses.noProgram"),
          courses: [course],
        });
      }
    }
    return groups;
  }, [courses, t]);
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
      className="min-h-full rounded-none border-none shadow-none"
    />
  ) : (
    <div className="p-6">
      <ErrorState error={{ message: t("academic:courses.invalidId") }} />
      <Button variant="secondary" onClick={closeInspector} className="mt-4">
        {t("academic:courses.back")}
      </Button>
    </div>
  );

  const totalCoursesCount = resource.data?.totalCount ?? courses.length;

  return (
    <>
      <div className="space-y-4">
        {/* 1. Unified Workspace Page Header (1:1 Student rhythm — zero fluff prose) */}
        <WorkspacePageHeader
          backLink={<WorkspaceBackLink />}
          headingId="courses-page-heading"
          busy={resource.loading || resource.refreshing}
          title={t("academic:courses.title")}
          count={
            !resource.loading && !resource.error
              ? totalCoursesCount.toLocaleString()
              : null
          }
          actions={
            <Button
              icon={Plus}
              onClick={() => openForm()}
              className="h-10 shrink-0 rounded-xl px-4"
            >
              {t("academic:courses.create")}
            </Button>
          }
        />

        {/* 1b. Clear 3-tier containment strip: Program ⊃ Course ⊃ Class */}
        <AcademicHierarchyStrip
          activeTier="courses"
          scopedProgram={scopedProgram}
        />

        {/* 2. Vibrant Squircle Status Filter Pills + Search & Scope */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <SectionPillTabs
            ariaLabel={t("academic:courses.title")}
            disabled={resource.loading}
            active={filters.status}
            onChange={(status) =>
              setFilters((current) => ({
                ...current,
                status: status as CourseStatus | "",
                pageNumber: 1,
              }))
            }
            items={courseStatuses.map((item): SectionPillItem<string> => {
              const iconMap = {
                "": { icon: Layers3, tone: "brand" as const },
                Active: { icon: PlayCircle, tone: "sky" as const },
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
            <label className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-none">
              <Search
                size={16}
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
              />
              <input
                type="search"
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
                className="h-10 w-full rounded-xl border border-line-dark bg-surface pl-9 pr-3 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-brand-600 focus:ring-2 focus:ring-brand-600/20 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </label>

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
              buttonClassName="!h-10 rounded-xl text-sm"
              className="w-full min-w-0 shrink-0 sm:w-48"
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
              buttonClassName="!h-10 rounded-xl text-sm"
              className="w-full min-w-0 shrink-0 sm:w-44"
            />
          </div>
        </div>

        {/* 3. Full-Width Course Groups (detail inspector opens as right slide-over drawer) */}
        <div className="min-w-0 space-y-4">
          {programResource.error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700"
            >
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
                className="rounded-xl border border-line bg-surface px-4 py-2.5 text-xs text-ink-muted"
              >
                {t("academic:courses.outside")}
              </p>
            )}

          {invalidProgramScope ? (
            <div className="rounded-2xl border border-line bg-surface p-6">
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
            <SkeletonState rows={6} />
          ) : resource.error ? (
            <div className="rounded-2xl border border-line bg-surface p-6">
              <ErrorState error={resource.error} onRetry={resource.reload} />
            </div>
          ) : !courses.length ? (
            <div className="rounded-2xl border border-line bg-surface p-8">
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
            <div
              className="flex min-w-0 flex-col gap-5"
              aria-label={t("academic:courses.list")}
            >
              {groupedByProgram.map((group) => (
                <section
                  key={group.programId}
                  className="rounded-2xl border border-line bg-surface-muted/30 p-4 sm:p-5"
                >
                  {/* Parent Program Band — makes Program ⊃ Course immediately visual */}
                  <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700">
                        <Layers3 size={16} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-brand-700">
                            {t("academic:hierarchy.tier1Badge")}
                          </span>
                          <Link
                            to={routes.program(group.programId)}
                            className="truncate text-sm font-bold text-ink no-underline hover:text-brand-700 hover:underline"
                          >
                            {group.programName}
                          </Link>
                          <span className="rounded-full bg-surface px-2 py-0.5 text-xs font-semibold tabular-nums text-ink-muted">
                            {t("academic:courses.count", {
                              count: group.courses.length,
                            })}
                          </span>
                        </div>
                      </div>
                    </div>

                    <Link
                      to={routes.program(group.programId)}
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-brand-700 no-underline hover:underline"
                    >
                      {t("academic:hierarchy.viewProgram")}
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  </div>

                  {/* Courses inside this Parent Program */}
                  <div className="grid min-w-0 grid-cols-1 gap-3.5 lg:grid-cols-2">
                    {group.courses.map((course) => {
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
                      const childClasses = classesByCourse.get(course.id) ?? [];
                      const visibleClasses = childClasses.slice(0, 4);
                      const remainingClasses = Math.max(
                        0,
                        course.classesCount - visibleClasses.length,
                      );
                      const canCreateClass =
                        course.status === "Active" &&
                        (course.programStatus === "Draft" ||
                          course.programStatus === "Active");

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
                                  setLifecycleAction({
                                    course,
                                    type: "archive",
                                  }),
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
                                  setLifecycleAction({
                                    course,
                                    type: "restore",
                                  }),
                              },
                            ]),
                        ...(canHardDelete && course.classesCount === 0
                          ? [
                              {
                                label: t("academic:actions.delete"),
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
                        <article
                          key={course.id}
                          onClick={() => selectCourse(course.id)}
                          className={cn(
                            "group relative flex min-w-0 cursor-pointer flex-col rounded-2xl border bg-surface p-4 transition-colors sm:p-5",
                            isSelected
                              ? "border-brand-500 ring-1 ring-brand-500/20"
                              : "border-line hover:border-teal-400/70",
                          )}
                        >
                          {/* Course Header: Teal BookOpen Emblem + Title + Level Badge */}
                          <div className="flex items-start gap-3">
                            <span
                              className={cn(
                                "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white shadow-xs",
                                course.status === "Archived"
                                  ? "bg-slate-500"
                                  : "bg-teal-600",
                              )}
                              aria-hidden="true"
                            >
                              {course.status === "Archived" ? (
                                <Archive className="h-5 w-5" />
                              ) : (
                                <BookOpen className="h-5 w-5" />
                              )}
                            </span>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  id={`course-select-${course.id}`}
                                  type="button"
                                  data-course-id={course.id}
                                  aria-pressed={isSelected}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    selectCourse(course.id);
                                  }}
                                  className="min-w-0 flex-1 cursor-pointer truncate border-0 bg-transparent p-0 text-left text-base font-bold text-ink transition-colors group-hover:text-brand-700"
                                  title={course.name}
                                >
                                  {course.name}
                                </button>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <span className="rounded-full border border-teal-500/25 bg-teal-500/10 px-2.5 py-0.5 text-xs font-semibold text-teal-700">
                                    {academicLevel(course.level)}
                                  </span>
                                  {course.status !== "Active" && (
                                    <StatusBadge status={course.status} />
                                  )}
                                </div>
                              </div>

                              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-muted">
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Users
                                    size={12}
                                    className="text-ink-subtle"
                                    aria-hidden="true"
                                  />
                                  <span className="font-semibold text-ink">
                                    {formatNumber(
                                      course.activeEnrollmentsCount,
                                    )}
                                    /{course.totalCapacity || "—"}
                                  </span>
                                  {course.totalCapacity > 0 && (
                                    <span className="text-ink-subtle">
                                      ({progressPct}%)
                                    </span>
                                  )}
                                </span>
                                <span
                                  className="text-line-dark"
                                  aria-hidden="true"
                                >
                                  ·
                                </span>
                                {readiness.hasGaps ? (
                                  <Link
                                    to={`${routes.classes}?courseId=${course.id}${readiness.preparing ? "" : "&setupIssue=All"}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className="inline-flex items-center gap-1 font-semibold text-amber-700 hover:underline"
                                  >
                                    <span className="truncate">
                                      {readiness.text}
                                    </span>
                                    <ArrowUpRight
                                      size={12}
                                      className="shrink-0"
                                    />
                                  </Link>
                                ) : (
                                  <span className="inline-flex items-center gap-1 font-medium text-ink-muted">
                                    {!readiness.closed &&
                                      course.operationalClassesCount > 0 && (
                                        <CheckCircle2
                                          size={12}
                                          className="shrink-0 text-emerald-600"
                                        />
                                      )}
                                    <span className="truncate">
                                      {readiness.text}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Nested Tier-3 Classes inside this Course */}
                          <div
                            className="mt-3.5 rounded-xl border border-line/70 bg-surface-muted/40 p-3"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                                <GraduationCap
                                  size={14}
                                  className="text-emerald-600"
                                  aria-hidden="true"
                                />
                                {t("academic:hierarchy.classesInside")} (
                                {formatNumber(course.classesCount)})
                              </span>
                              {canCreateClass ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCreatingClassCourse({
                                      id: course.id,
                                      name: course.name,
                                      programId: course.programId,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                                >
                                  <Plus size={12} aria-hidden="true" />
                                  {t("academic:classes.create")}
                                </button>
                              ) : null}
                            </div>

                            {visibleClasses.length > 0 ? (
                              <div className="mt-2 flex flex-wrap gap-1.5">
                                {visibleClasses.map((cls) => (
                                  <Link
                                    key={cls.id}
                                    to={`${routes.class(cls.id)}?courseId=${course.id}`}
                                    className="group/cls inline-flex max-w-full items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink no-underline transition-colors hover:border-emerald-400/80 hover:text-brand-700"
                                  >
                                    <span
                                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500"
                                      aria-hidden="true"
                                    />
                                    <span className="truncate">{cls.name}</span>
                                    <span className="shrink-0 font-normal tabular-nums text-ink-subtle">
                                      {cls.activeEnrollmentsCount}/
                                      {cls.capacity}
                                    </span>
                                    <ChevronRight
                                      size={12}
                                      className="shrink-0 text-ink-subtle group-hover/cls:text-brand-700"
                                      aria-hidden="true"
                                    />
                                  </Link>
                                ))}
                                {remainingClasses > 0 ? (
                                  <Link
                                    to={`${routes.classes}?courseId=${course.id}`}
                                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-line-dark px-2.5 py-1.5 text-xs font-semibold text-brand-700 no-underline hover:border-brand-400"
                                  >
                                    {t("academic:hierarchy.moreClasses", {
                                      count: remainingClasses,
                                    })}
                                  </Link>
                                ) : null}
                              </div>
                            ) : (
                              <p className="mt-1.5 text-xs text-ink-muted">
                                {t("academic:hierarchy.noClassesYet")}
                              </p>
                            )}
                          </div>

                          {/* Clean Footer */}
                          <div
                            className="mt-auto flex items-center justify-between gap-2 pt-3.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ActionMenu
                              label={t("academic:actions.actionsFor", {
                                name: course.name,
                              })}
                              items={actionMenuItems}
                              size="sm"
                            />
                            <div className="flex items-center gap-2">
                              <Button
                                size="sm"
                                variant={isSelected ? "primary" : "secondary"}
                                className="h-9"
                                onClick={() => selectCourse(course.id)}
                              >
                                {t("academic:hierarchy.details")}
                              </Button>
                              <Link
                                to={`${routes.classes}?courseId=${course.id}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-dark bg-surface px-3 text-xs font-semibold text-ink no-underline transition-colors hover:border-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-700"
                              >
                                <span>
                                  {t("academic:hierarchy.openClasses")}
                                </span>
                                <ArrowRight size={13} aria-hidden="true" />
                              </Link>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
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
        title={t("academic:courses.overview")}
        presentation="drawer"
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
