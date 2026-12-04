import { useEffect, useRef, useState, type ComponentType } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Archive,
  BarChart3,
  BookOpen,
  Calendar,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  Copy,
  Folder,
  Pencil,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { translate as tr } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/formatting";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { toast } from "@/shared/utils/toast";
import { cn } from "@/shared/utils/cn";
import { Button, StatusBadge, Toast } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import DuplicateClassDialog from "@/features/coordinator/components/DuplicateClassDialog";
import DeleteWithContentsDialog from "@/features/coordinator/components/DeleteWithContentsDialog";
import ClassStudentsTab from "@/features/coordinator/components/ClassStudentsTab";
import ClassSetupTab from "@/features/coordinator/components/ClassSetupTab";
import ClassSessionsTab from "@/features/coordinator/components/ClassSessionsTab";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { getClassWorkspaceState } from "@/features/coordinator/utils/classWorkspaceState";
import {
  AcademicNotice,
  formatAcademicMessage,
  type AcademicError,
  type AcademicFeedback,
} from "@/features/coordinator/utils/academicMessage";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { ClassMaterialsView } from "@/features/mentor/components/ClassMaterialsView";
import { ClassResultsView } from "@/features/mentor/components/ClassResultsView";
import SessionSlotList from "@/features/hope-school/components/class-workspace/SessionSlotList";
import { initialSlot } from "@/features/hope-school/components/class-workspace/slots";
import AdminClassSwitcher from "../components/class-workspace/AdminClassSwitcher";
import AdminClassAssignmentsView from "../components/class-workspace/AdminClassAssignmentsView";
import AdminSessionView, {
  SESSION_TABS,
  type SessionTab,
} from "../components/class-workspace/AdminSessionView";
import { toSlots } from "../components/class-workspace/adminSlots";

type View =
  | "session"
  | "materials"
  | "assignments"
  | "results"
  | "students"
  | "sessions"
  | "setup";
const VIEWS: readonly View[] = [
  "session",
  "materials",
  "assignments",
  "results",
  "students",
  "sessions",
  "setup",
];

/** Old class tab URLs keep working: they open the matching view of this workspace. */
const LEGACY_PATHS: Record<string, { view: View; hash?: string }> = {
  sessions: { view: "sessions" },
  settings: { view: "setup" },
  setup: { view: "setup" },
  schedule: { view: "setup", hash: "schedule" },
  mentor: { view: "setup", hash: "mentor" },
  students: { view: "students" },
};

const DESKTOP_RAIL = "(min-width: 900px)";

function positiveId(value: string | undefined): number | undefined {
  if (!value || !/^\d+$/.test(value)) return undefined;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

function isDesktop() {
  return (
    typeof window !== "undefined" && window.matchMedia(DESKTOP_RAIL).matches
  );
}

/**
 * Admin class workspace, laid out like the mentor's Class Room: a compact header (breadcrumb,
 * class switcher, view switcher, management actions), the lesson rail and one main panel. Lessons,
 * assignments, materials and results are read-only; attendance can be recorded or corrected by the
 * Admin once a lesson has started; students and setup keep every management feature of the
 * coordinator workspace.
 */
export default function AdminClassWorkspacePage() {
  const location = useLocation();
  const params = useParams();
  const routes = useAcademicRoutes();
  const classId = positiveId(params.classId);
  const legacy =
    params.sessionId === undefined
      ? LEGACY_PATHS[location.pathname.split("/").pop() ?? ""]
      : undefined;
  // Old tab URLs (…/classes/7/settings, …/mentor) become this workspace's `?view=`.
  if (classId !== undefined && legacy) {
    const search = new URLSearchParams(location.search);
    search.set("view", legacy.view);
    return (
      <Navigate
        replace
        state={location.state}
        to={{
          pathname: routes.class(classId),
          search: `?${search}`,
          hash: legacy.hash ? `#${legacy.hash}` : location.hash,
        }}
      />
    );
  }
  return <ClassWorkspace />;
}

function ClassWorkspace() {
  const { t } = useTranslation();
  useTranslation("hopeRep");
  const routes = useAcademicRoutes();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const classId = positiveId(params.classId);
  const sessionId = positiveId(params.sessionId);
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceRef = useRef<HTMLDivElement>(null);
  const canDeleteWithContents = useCanDeleteWithContents();

  const rawView = searchParams.get("view");
  const rawTab = searchParams.get("tab");
  const tab: SessionTab = SESSION_TABS.includes(rawTab as SessionTab)
    ? (rawTab as SessionTab)
    : "overview";
  // A lesson in the URL is always the Slots view; with no view at all the lessons are the default.
  const view: View =
    sessionId !== undefined
      ? "session"
      : VIEWS.includes(rawView as View)
        ? (rawView as View)
        : "session";

  const [railOpen, setRailOpen] = useState(isDesktop);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const [editingClass, setEditingClass] = useState(false);
  const [duplicatingClass, setDuplicatingClass] = useState(false);
  const [feedback, setFeedback] = useState<AcademicFeedback | null>(null);
  const [removalAction, setRemovalAction] = useState<
    "archive" | "delete" | null
  >(null);
  const [deletingWithContents, setDeletingWithContents] = useState(false);
  const [removalBusy, setRemovalBusy] = useState(false);
  const [removalError, setRemovalError] = useState<AcademicError>(null);

  // Same query key as the coordinator workspace, so both share one cached class.
  const resource = useApiResource(
    (signal) => classesApi.get(classId ?? 0, { signal }),
    [classId],
    {
      queryKey: coordinatorQueryKeys.classes.detail(classId ?? 0),
      enabled: classId !== undefined,
    },
  );
  const classDetail = resource.data;

  // Prefixed "sessions" so the academic operations' invalidation refreshes the rail too.
  const sessionList = useQuery({
    queryKey: ["sessions", "admin-class-workspace", classId],
    queryFn: ({ signal }) =>
      sessionsApi.listAll({ classId: classId ?? 0 }, { signal }),
    enabled: classId !== undefined,
  });
  const slots = toSlots(sessionList.data ?? []);
  const sessionsKnown = sessionList.data !== undefined;

  const session = useQuery({
    queryKey: ["sessions", "admin-class-workspace", "detail", sessionId],
    queryFn: ({ signal }) => sessionsApi.get(sessionId ?? 0, { signal }),
    enabled: classId !== undefined && sessionId !== undefined,
    // Moving between lessons keeps the current one on screen until the next arrives.
    placeholderData: keepPreviousData,
  });
  // The lesson must belong to the class in the URL.
  const wrongClass =
    session.data !== undefined &&
    classId !== undefined &&
    session.data.classId !== classId;

  // The Slots view always shows a lesson: pin the current/next one in the URL.
  const pinned = initialSlot(slots, now)?.sessionId;
  useEffect(() => {
    if (view !== "session" || sessionId !== undefined || pinned === undefined)
      return;
    navigate(
      `${routes.class(classId ?? 0)}/sessions/${pinned}?view=session&tab=${tab}`,
      { replace: true },
    );
  }, [view, sessionId, pinned, classId, tab, navigate, routes]);

  // On narrow screens the view switcher scrolls sideways: keep the open view visible.
  const viewsNavRef = useRef<HTMLElement>(null);
  const loaded = classDetail !== null;
  useEffect(() => {
    const nav = viewsNavRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < navBox.left) nav.scrollLeft -= navBox.left - box.left;
    else if (box.right > navBox.right)
      nav.scrollLeft += box.right - navBox.right;
  }, [view, loaded]);

  const base = routes.class(classId ?? 0);
  const scrollTop = () => workspaceRef.current?.scrollTo({ top: 0 });

  // Class and session data change through the management tabs, dialogs and the timetable.
  const refreshAll = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.classes.all,
      }),
      queryClient.invalidateQueries({ queryKey: ["admin-class-workspace"] }),
      queryClient.invalidateQueries({ queryKey: ["sessions"] }),
      queryClient.invalidateQueries({ queryKey: ["class-results", classId] }),
      queryClient.invalidateQueries({ queryKey: ["class-materials", classId] }),
    ]);

  const handleFeedback = (message: AcademicFeedback) => {
    setFeedback(message);
    void refreshAll();
  };

  function openSession(id: number, replace = false) {
    scrollTop();
    if (!isDesktop()) setRailOpen(false);
    navigate(`${base}/sessions/${id}?view=session&tab=${tab}`, { replace });
  }

  function openView(next: View, hash = "") {
    scrollTop();
    if (next === "session") {
      setRailOpen(isDesktop());
      const target = sessionId ?? pinned;
      navigate(
        target !== undefined
          ? `${base}/sessions/${target}?view=session&tab=${tab}`
          : `${base}?view=session`,
      );
    } else navigate(`${base}?view=${next}${hash ? `#${hash}` : ""}`);
  }

  function openClass(id: number) {
    scrollTop();
    setRailOpen(isDesktop());
    const target = routes.class(id);
    navigate(
      view === "session"
        ? `${target}?view=session&tab=overview`
        : `${target}?view=${view}`,
    );
  }

  function openTab(value: SessionTab) {
    const next = new URLSearchParams(searchParams);
    next.set("view", "session");
    next.set("tab", value);
    setSearchParams(next, { replace: true, preventScrollReset: true });
  }

  const goBack = () => navigate(routes.classes);

  const completeDeleteWithContents = async (name: string) => {
    setDeletingWithContents(false);
    await Promise.all([
      refreshAll(),
      queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.courses.all,
      }),
      queryClient.invalidateQueries({
        queryKey: coordinatorQueryKeys.programs.all,
      }),
    ]);
    toast.success(
      <AcademicNotice
        message={{ key: "deleteAll.deleted.class", values: { name } }}
      />,
    );
    goBack();
  };

  const removeClass = async () => {
    if (!removalAction || !classDetail) return;
    setRemovalBusy(true);
    setRemovalError(null);
    try {
      if (removalAction === "delete") await classesApi.delete(classDetail.id);
      else await classesApi.archive(classDetail.id);
      await Promise.all([
        refreshAll(),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
      toast.success(
        <AcademicNotice
          message={{
            key:
              removalAction === "delete"
                ? "classWorkspace.deleted"
                : "classWorkspace.archived",
            values: { name: classDetail.name },
          }}
        />,
      );
      goBack();
    } catch (error) {
      setRemovalError(normalizeApiError(error));
      setRemovalBusy(false);
    }
  };

  if (classId === undefined) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-4 sm:p-8">
        <Link
          to={routes.classes}
          className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-brand-700"
        >
          <ChevronLeft className="size-4" />
          {tr("hopeRep:classesTitle")}
        </Link>
        <ErrorState
          error={{ message: t("academic:classWorkspace.notFound") }}
        />
      </div>
    );
  }
  if (resource.error) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-4 sm:p-8">
        <Link
          to={routes.classes}
          className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-brand-700"
        >
          <ChevronLeft className="size-4" />
          {tr("hopeRep:classesTitle")}
        </Link>
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }
  if (!classDetail) {
    return (
      <div className="p-8">
        <LoadingState label={t("academic:classWorkspace.loading")} />
      </div>
    );
  }

  const archived =
    classDetail.status === "Archived" ||
    classDetail.courseStatus === "Archived" ||
    classDetail.programStatus === "Completed" ||
    classDetail.programStatus === "Archived";
  const workspace = getClassWorkspaceState(classDetail);

  const counted = slots.filter((s) => s.status !== "Cancelled");
  const views: {
    mode: View;
    label: string;
    icon: ComponentType<{ className?: string }>;
    count: number | undefined;
  }[] = [
    {
      mode: "session",
      label: tr("hopeRep:viewSlots"),
      icon: Calendar,
      count: sessionsKnown ? counted.length : undefined,
    },
    {
      mode: "materials",
      label: tr("hopeRep:viewMaterials"),
      icon: Folder,
      count: undefined,
    },
    {
      mode: "assignments",
      label: tr("hopeRep:viewAssignments"),
      icon: BookOpen,
      count: undefined,
    },
    {
      mode: "results",
      label: tr("hopeRep:viewResults"),
      icon: BarChart3,
      count: undefined,
    },
    {
      mode: "students",
      label: t("academic:classWorkspace.students"),
      icon: Users,
      count: classDetail.activeEnrollmentsCount,
    },
    {
      mode: "sessions",
      label: t("academic:classWorkspace.sessions"),
      icon: CalendarClock,
      count: undefined,
    },
    {
      mode: "setup",
      label: t("academic:classWorkspace.settings"),
      icon: Settings2,
      count: undefined,
    },
  ];

  const index = slots.findIndex((s) => s.sessionId === sessionId);
  const slot = index >= 0 ? slots[index] : undefined;
  const previous = index > 0 ? slots[index - 1] : undefined;
  const next =
    index >= 0 && index < slots.length - 1 ? slots[index + 1] : undefined;

  return (
    <div
      ref={workspaceRef}
      data-workspace-scroll
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto bg-transparent"
    >
      <header className="relative z-40 shrink-0 px-4 py-2 sm:px-5 lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-1.5 flex min-w-0 items-center gap-2 text-xs text-ink-muted">
              <Link
                to={routes.classes}
                aria-label={tr("hopeRep:classesTitle")}
                className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
                {tr("hopeRep:classesTitle")}
              </Link>
              <span aria-hidden="true">/</span>
              <Link
                to={routes.course(classDetail.courseId)}
                aria-label={t("academic:navigation.course")}
                title={t("academic:navigation.course")}
                className="min-w-0 truncate hover:text-brand-700"
              >
                {classDetail.courseName}
              </Link>
            </div>
            <AdminClassSwitcher
              classId={classDetail.id}
              className={classDetail.name}
              onSelect={openClass}
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <Users className="size-4" />
                {classDetail.activeEnrollmentsCount}/{classDetail.capacity}{" "}
                {t("academic:classWorkspace.enrolledLabel")}
              </span>
              <StatusBadge status={classDetail.status} />
            </AdminClassSwitcher>
          </div>
          <div className="flex min-w-0 max-w-full items-center gap-2">
            <nav
              ref={viewsNavRef}
              aria-label={tr("hopeRep:workspaceViews")}
              className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1"
            >
              {views.map(({ mode, label, icon: Icon, count }) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => openView(mode)}
                  aria-current={view === mode ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-9 min-w-0 shrink-0 items-center gap-2 rounded-lg px-2 text-xs transition-colors sm:px-3",
                    view === mode
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "text-ink-muted hover:bg-slate-100",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{label}</span>
                  {count !== undefined ? (
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        view !== mode && "hidden sm:inline",
                      )}
                    >
                      {formatNumber(count)}
                    </span>
                  ) : null}
                </button>
              ))}
            </nav>
            {!workspace.closed ? (
              <Button
                variant="secondary"
                icon={Pencil}
                size="sm"
                onClick={() => setEditingClass(true)}
                className="h-10 shrink-0 text-xs font-bold"
              >
                {t("academic:classes.edit")}
              </Button>
            ) : null}
            <ActionMenu
              items={[
                {
                  label: t("academic:classWorkspace.duplicate"),
                  icon: Copy,
                  onSelect: () => setDuplicatingClass(true),
                },
                ...(classDetail.canDeletePermanently
                  ? [
                      {
                        label: t("academic:actions.delete"),
                        icon: Trash2,
                        tone: "danger" as const,
                        onSelect: () => {
                          setRemovalError(null);
                          setRemovalAction("delete");
                        },
                      },
                    ]
                  : !archived
                    ? [
                        {
                          label:
                            classDetail.activeEnrollmentsCount > 0
                              ? t("academic:classWorkspace.archiveUnavailable")
                              : t("academic:classWorkspace.archive"),
                          icon: Archive,
                          disabled: classDetail.activeEnrollmentsCount > 0,
                          onSelect: () => {
                            setRemovalError(null);
                            setRemovalAction("archive");
                          },
                        },
                      ]
                    : canDeleteWithContents
                      ? []
                      : [
                          {
                            label: t("academic:classWorkspace.deleteBlocked"),
                            icon: Trash2,
                            tone: "danger" as const,
                            disabled: true,
                            onSelect: () => {},
                          },
                        ]),
                // A class with history cannot be deleted plainly; Admin may delete it with its contents.
                ...(offersDeleteWithContents(
                  canDeleteWithContents,
                  classDetail.canDeletePermanently,
                  !classDetail.canDeletePermanently,
                )
                  ? [
                      {
                        label: t("academic:deleteAll.menu.class"),
                        icon: Trash2,
                        tone: "danger" as const,
                        onSelect: () => setDeletingWithContents(true),
                      },
                    ]
                  : []),
              ]}
            />
          </div>
        </div>
      </header>

      <div className="flex w-full min-w-0 flex-1 flex-col bg-transparent">
        {view === "results" ? (
          <ClassResultsView currentClass={classDetail} readOnly />
        ) : null}

        {view === "materials" ? (
          <ClassMaterialsView currentClass={classDetail} isMentor={false} />
        ) : null}

        {view === "assignments" ? (
          <AdminClassAssignmentsView classId={classDetail.id} />
        ) : null}

        {view === "students" ? (
          <div className="min-w-0 p-4 sm:p-6">
            <ClassStudentsTab classDetail={classDetail} />
          </div>
        ) : null}

        {view === "sessions" ? (
          <div className="min-w-0">
            <ClassSessionsTab
              key={classDetail.id}
              classDetail={classDetail}
              onFeedback={handleFeedback}
              onGoToSetup={() => openView("setup")}
              onGenerateSessions={() => openView("setup", "generate")}
            />
          </div>
        ) : null}

        {view === "setup" ? (
          <div className="min-w-0">
            <ClassSetupTab
              key={`setup-${location.hash}`}
              classDetail={classDetail}
              onFeedback={handleFeedback}
              onSessionsGenerated={() => void refreshAll()}
              onEditClass={() => setEditingClass(true)}
              onOpenSessions={() => openView("sessions")}
              initialSection={location.hash.slice(1)}
            />
          </div>
        ) : null}

        {view === "session" ? (
          <>
            {!railOpen && slots.length > 0 ? (
              <div className="mx-4 mb-4 sm:mx-6 lg:mx-8">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={railOpen}
                  aria-controls="session-slots"
                  aria-label={tr("hopeRep:showSlots")}
                  className="w-full justify-between bg-white lg:w-auto"
                  onClick={() => setRailOpen(true)}
                >
                  <span className="inline-flex items-center gap-2 text-left">
                    <Calendar className="size-4 shrink-0" />
                    {tr("hopeRep:slotsTitle")}
                  </span>
                  <ChevronDown className="size-4" />
                </Button>
              </div>
            ) : null}
            {sessionList.isError ? (
              <div className="p-6">
                <ErrorState
                  error={normalizeApiError(sessionList.error)}
                  onRetry={() => void sessionList.refetch()}
                />
              </div>
            ) : sessionsKnown && slots.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title={tr("hopeRep:noLessonsYet")}
                  description={tr("admin:classWorkspace.noLessonsHelp")}
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => openView("setup")}
                    >
                      {t("academic:classWorkspace.settings")}
                    </Button>
                  }
                />
              </div>
            ) : (
              <div className="mx-4 mb-5 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
                <SessionSlotList
                  sessions={slots}
                  selectedId={sessionId}
                  now={now}
                  open={railOpen}
                  onToggle={setRailOpen}
                  onSelect={openSession}
                  onPreview={(id) =>
                    void queryClient.prefetchQuery({
                      queryKey: [
                        "sessions",
                        "admin-class-workspace",
                        "detail",
                        id,
                      ],
                      queryFn: ({ signal }) => sessionsApi.get(id, { signal }),
                    })
                  }
                />
                <div className="flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-white">
                  {session.isError || wrongClass ? (
                    <div className="p-6">
                      <ErrorState
                        error={
                          session.isError
                            ? normalizeApiError(session.error)
                            : { message: tr("hopeRep:classNotFound") }
                        }
                        onRetry={
                          session.isError
                            ? () => void session.refetch()
                            : undefined
                        }
                      />
                    </div>
                  ) : session.data && sessionId !== undefined ? (
                    <div
                      className={cn(
                        "flex min-w-0 flex-1 flex-col",
                        session.isPlaceholderData && "opacity-60",
                      )}
                      aria-busy={session.isPlaceholderData}
                    >
                      <AdminSessionView
                        classId={classDetail.id}
                        session={session.data}
                        number={slot?.number ?? index + 1}
                        total={counted.length}
                        now={now}
                        tab={tab}
                        onTab={openTab}
                        previous={previous}
                        next={next}
                        onOpen={openSession}
                      />
                    </div>
                  ) : (
                    <div className="p-6">
                      <LoadingState label={tr("hopeRep:lessonLoading")} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </div>

      <ClassEditorDialog
        open={editingClass}
        classItem={classDetail}
        courseId={classDetail.courseId}
        courseName={classDetail.courseName}
        onClose={() => setEditingClass(false)}
        onSaved={() =>
          handleFeedback({
            tone: "success",
            text: { key: "classWorkspace.updated" },
          })
        }
      />

      <DuplicateClassDialog
        open={duplicatingClass}
        sourceClass={classDetail}
        onClose={() => setDuplicatingClass(false)}
        onDuplicated={(result) => {
          setDuplicatingClass(false);
          const nextScope = new URLSearchParams(location.search);
          ["view", "tab", "search", "status", "page"].forEach((key) =>
            nextScope.delete(key),
          );
          nextScope.set("courseId", String(result.targetCourseId));
          if (result.targetCourseId !== classDetail.courseId)
            nextScope.delete("programId");
          void refreshAll();
          navigate(`${routes.classSetup(result.createdClassId)}?${nextScope}`, {
            state: location.state,
          });
        }}
      />

      <ConfirmDialog
        open={removalAction !== null}
        title={
          removalAction === "delete"
            ? t("academic:classWorkspace.deleteTitle")
            : t("academic:classWorkspace.archiveTitle")
        }
        description={
          removalAction === "delete"
            ? t("academic:classWorkspace.deleteHelp", {
                name: classDetail.name,
              })
            : t("academic:classWorkspace.archiveHelp", {
                name: classDetail.name,
              })
        }
        confirmLabel={
          removalAction === "delete"
            ? t("academic:actions.delete")
            : t("academic:classWorkspace.archive")
        }
        tone={removalAction === "delete" ? "danger" : "secondary"}
        busy={removalBusy}
        error={formatAcademicMessage(removalError)}
        onCancel={() => setRemovalAction(null)}
        onConfirm={() => void removeClass()}
      />

      {deletingWithContents ? (
        <DeleteWithContentsDialog
          open
          kind="Class"
          record={{ id: classDetail.id, name: classDetail.name }}
          onClose={() => setDeletingWithContents(false)}
          onDeleted={(result) =>
            void completeDeleteWithContents(result.impact.name)
          }
        />
      ) : null}

      {feedback ? (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <AcademicNotice message={feedback.text} />
        </Toast>
      ) : null}
    </div>
  );
}
