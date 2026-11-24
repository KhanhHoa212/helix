import {
  Suspense,
  lazy,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Folder,
  RotateCcw,
  Users,
  Video,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { getLanguage, translate as tr } from "@/shared/i18n/config";
import { getErrorMessage } from "@/shared/i18n/errorMessages";
import { formatNumber } from "@/shared/i18n/formatting";
import { normalizeApiError } from "@/shared/api/apiError";
import { toast } from "@/shared/utils/toast";
import { cn } from "@/shared/utils/cn";
import { Badge, Button } from "@/components/ui";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/common/AsyncStates";
import { useAuth } from "@/features/auth/AuthContext";
import { hopeSchoolApi } from "../api/hopeSchoolApi";
import { formatTimeRange } from "../reportFormat";
import {
  classAssignmentsQuery,
  classMaterialsQuery,
  classQuery,
  classSessionQuery,
  loadReportStudentModal,
  prefetchReportStudent,
  type ReportStudentTarget,
} from "../reportQueries";
import ClassSwitcher from "../components/class-workspace/ClassSwitcher";
import SessionSlotList from "../components/class-workspace/SessionSlotList";
import ClassOverviewPanel from "../components/class-workspace/ClassOverviewPanel";
import ClassMaterialsView from "../components/class-workspace/ClassMaterialsView";
import ClassAssignmentsView from "../components/class-workspace/ClassAssignmentsView";
import ViewShell from "../components/class-workspace/ViewShell";
import SessionOverviewPanel from "../components/class-workspace/SessionOverviewPanel";
import SessionAttendancePanel from "../components/class-workspace/SessionAttendancePanel";
import SessionAssignmentsPanel from "../components/class-workspace/SessionAssignmentsPanel";
import SessionMaterialsPanel from "../components/class-workspace/SessionMaterialsPanel";
import {
  formatLongDate,
  formatMonthTile,
  initialSlot,
  slotPhase,
} from "../components/class-workspace/slots";
import type { StudentRowActions } from "../components/report/StudentReportTable";
import type { HopeSessionDetail, HopeSessionSlot } from "../types";
import { downloadBlob } from "@/shared/utils/downloadFile";

// The student modal is only needed after a click, so its code loads on demand.
const ReportStudentModal = lazy(loadReportStudentModal);

const TABS = ["overview", "attendance", "assignments", "materials"] as const;
type Tab = (typeof TABS)[number];

type View = "session" | "materials" | "assignments" | "results";
const VIEWS: readonly View[] = [
  "session",
  "materials",
  "assignments",
  "results",
];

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

function SessionView({
  classId,
  session,
  slot,
  total,
  now,
  tab,
  onTab,
  previous,
  next,
  onOpen,
}: {
  classId: number;
  session: HopeSessionDetail;
  slot: HopeSessionSlot | undefined;
  total: number;
  now: number;
  tab: Tab;
  onTab: (tab: Tab) => void;
  previous: HopeSessionSlot | undefined;
  next: HopeSessionSlot | undefined;
  onOpen: (sessionId: number) => void;
}) {
  const phase = slotPhase(
    { status: session.status, date: session.date, endTime: session.endTime },
    now,
  );
  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "overview", label: tr("hopeRep:tabOverview") },
    {
      value: "attendance",
      label: tr("hopeRep:tabAttendance"),
      count: session.attendance.length,
    },
    {
      value: "assignments",
      label: tr("hopeRep:tabAssignments"),
      count: session.assignments.length,
    },
    {
      value: "materials",
      label: tr("hopeRep:tabMaterials"),
      count: session.materials.length,
    },
  ];
  const online = session.meetingLink
    ? "hopeRep:onlineReady"
    : session.hasMeetingLink
      ? "hopeRep:onlineOpensSoon"
      : "hopeRep:onlineNone";

  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="shrink-0 bg-white px-4 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex w-full min-w-0 items-start gap-3 sm:w-auto sm:flex-1">
            <div
              aria-hidden="true"
              className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800"
            >
              <strong className="text-2xl font-semibold leading-7">
                {Number(session.date.slice(8, 10))}
              </strong>
              <span className="text-xs font-medium">
                {formatMonthTile(session.date, getLanguage())}
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xs font-medium text-ink-muted">
                  {tr("hopeRep:slotPosition", {
                    number: String(session.number).padStart(2, "0"),
                    total,
                  })}
                </span>
                <Badge
                  tone={
                    phase === "cancelled"
                      ? "danger"
                      : phase === "ended"
                        ? "success"
                        : phase === "live"
                          ? "info"
                          : "warning"
                  }
                  className="text-xs font-medium"
                >
                  {phase === "cancelled"
                    ? tr("hopeRep:sessionStatusCancelled")
                    : phase === "ended"
                      ? tr("hopeRep:sessionStatusCompleted")
                      : phase === "live"
                        ? tr("hopeRep:sessionStatusInProgress")
                        : tr("hopeRep:sessionStatusScheduled")}
                </Badge>
              </div>
              <h2 className="break-words text-lg font-semibold text-ink">
                {formatLongDate(session.date)}
              </h2>
              {session.title ? (
                <p className="mt-0.5 break-words text-sm text-ink-muted">
                  {session.title}
                </p>
              ) : null}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Clock className="size-4" />
                  {formatTimeRange(session.startTime, session.endTime)}
                </span>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Users className="size-3.5 shrink-0" />
                  {session.mentorName ?? "—"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Video className="size-3.5 shrink-0" />
                  {tr(online)}
                </span>
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              aria-label={tr("hopeRep:previousLesson")}
              title={tr("hopeRep:previousLesson")}
              disabled={!previous}
              onClick={() => previous && onOpen(previous.sessionId)}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label={tr("hopeRep:nextLessonButton")}
              title={tr("hopeRep:nextLessonButton")}
              disabled={!next}
              onClick={() => next && onOpen(next.sessionId)}
              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>

        <nav
          aria-label={tr("hopeRep:lessonTabs")}
          className="mt-3 flex min-w-0 items-center gap-4 overflow-x-auto sm:gap-6"
        >
          {tabs.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => onTab(t.value)}
              aria-current={tab === t.value ? "page" : undefined}
              className={cn(
                "min-h-9 shrink-0 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                tab === t.value
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-ink-muted hover:text-ink",
              )}
            >
              {t.label}
              {t.count !== undefined ? (
                <span
                  aria-hidden="true"
                  className="ml-1 rounded bg-brand-50 px-1 text-[10px] tabular-nums"
                >
                  {formatNumber(t.count)}
                </span>
              ) : null}
            </button>
          ))}
        </nav>
      </div>

      <div className="min-w-0 p-4" data-slot-id={slot?.sessionId}>
        {tab === "overview" ? <SessionOverviewPanel session={session} /> : null}
        {tab === "attendance" ? (
          <SessionAttendancePanel
            rows={session.attendance}
            cancelled={session.status === "Cancelled"}
          />
        ) : null}
        {tab === "assignments" ? (
          <SessionAssignmentsPanel assignments={session.assignments} />
        ) : null}
        {tab === "materials" ? (
          <SessionMaterialsPanel
            classId={classId}
            materials={session.materials}
          />
        ) : null}
      </div>
    </div>
  );
}

/**
 * Read-only class workspace for Hope School, laid out like the mentor's Class Room: a compact
 * header (breadcrumb, class switcher, view switcher), the lesson rail, and one main panel for
 * Slots, Materials, Assignments or Results. Nothing here can change data.
 */
export default function HopeClassWorkspacePage() {
  useTranslation("hopeRep");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const params = useParams();
  const classId = positiveId(params.classId);
  const sessionId = positiveId(params.sessionId);
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceRef = useRef<HTMLDivElement>(null);

  const rawView = searchParams.get("view");
  const rawTab = searchParams.get("tab");
  const tab: Tab = TABS.includes(rawTab as Tab) ? (rawTab as Tab) : "overview";
  // A lesson in the URL is always the Slots view; with no view at all the lessons are the default.
  const view: View =
    sessionId !== undefined
      ? "session"
      : VIEWS.includes(rawView as View)
        ? (rawView as View)
        : "session";

  const [studentTarget, setStudentTarget] =
    useState<ReportStudentTarget | null>(null);
  const [exporting, setExporting] = useState(false);
  const [railOpen, setRailOpen] = useState(isDesktop);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const detail = useQuery({
    ...classQuery(user?.id, classId ?? 0),
    enabled: classId !== undefined,
  });
  const session = useQuery({
    ...classSessionQuery(user?.id, classId ?? 0, sessionId ?? 0),
    enabled: classId !== undefined && sessionId !== undefined,
    // Moving between lessons keeps the current one on screen until the next arrives.
    placeholderData: keepPreviousData,
  });
  const materials = useQuery({
    ...classMaterialsQuery(user?.id, classId ?? 0),
    enabled: classId !== undefined && view === "materials",
  });
  const assignments = useQuery({
    ...classAssignmentsQuery(user?.id, classId ?? 0),
    enabled:
      classId !== undefined && (view === "assignments" || view === "results"),
  });

  const sessions = detail.data?.sessions ?? [];
  const sessionsKnown = detail.data !== undefined;

  // The Slots view always shows a lesson: pin the current/next one in the URL.
  const pinned = initialSlot(sessions, now)?.sessionId;
  useEffect(() => {
    if (view !== "session" || sessionId !== undefined || pinned === undefined)
      return;
    navigate(
      `/hope-school-rep/classes/${classId}/sessions/${pinned}?view=session&tab=${tab}`,
      { replace: true },
    );
  }, [view, sessionId, pinned, classId, tab, navigate]);

  // On narrow screens the view switcher scrolls sideways: keep the open view visible
  // (e.g. Results, the last one, opened from a link). Only the switcher scrolls, not the page.
  // Counts arriving later widen the buttons, so it re-runs when they load.
  const viewsNavRef = useRef<HTMLElement>(null);
  const materialsCount = materials.data?.length;
  const assignmentsCount = assignments.data?.length;
  useEffect(() => {
    const nav = viewsNavRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const navBox = nav.getBoundingClientRect();
    const box = active.getBoundingClientRect();
    if (box.left < navBox.left) nav.scrollLeft -= navBox.left - box.left;
    else if (box.right > navBox.right)
      nav.scrollLeft += box.right - navBox.right;
  }, [view, sessionsKnown, materialsCount, assignmentsCount]);

  // The React Compiler memoizes these handlers; no manual useMemo needed.
  const actions: StudentRowActions = {
    onOpen: (cls, studentId) => setStudentTarget({ classId: cls, studentId }),
    onPreview: (cls, studentId) =>
      prefetchReportStudent(queryClient, user?.id, {
        classId: cls,
        studentId,
      }),
  };

  const base = `/hope-school-rep/classes/${classId}`;
  const scrollTop = () => workspaceRef.current?.scrollTo({ top: 0 });

  function openSession(id: number, replace = false) {
    scrollTop();
    if (!isDesktop()) setRailOpen(false);
    navigate(`${base}/sessions/${id}?view=session&tab=${tab}`, { replace });
  }

  function openView(next: View) {
    scrollTop();
    if (next === "session") {
      setRailOpen(isDesktop());
      const target = sessionId ?? pinned;
      navigate(
        target !== undefined
          ? `${base}/sessions/${target}?view=session&tab=${tab}`
          : `${base}?view=session`,
      );
    } else navigate(`${base}?view=${next}`);
  }

  function openClass(id: number) {
    scrollTop();
    setRailOpen(isDesktop());
    const target = `/hope-school-rep/classes/${id}`;
    navigate(
      view === "session"
        ? `${target}?view=session&tab=overview`
        : `${target}?view=${view}`,
    );
  }

  function openTab(value: Tab) {
    const next = new URLSearchParams(searchParams);
    next.set("view", "session");
    next.set("tab", value);
    setSearchParams(next, { replace: true, preventScrollReset: true });
  }

  async function exportClass() {
    if (!classId || exporting) return;
    setExporting(true);
    try {
      const blob = await hopeSchoolApi.exportClass(classId, getLanguage());
      downloadBlob(blob, `hope_school_class_${classId}.xlsx`);
      toast.success(tr("hopeRep:reportExported"));
    } catch (cause) {
      toast.error(getErrorMessage(normalizeApiError(cause)));
    } finally {
      setExporting(false);
    }
  }

  const card = detail.data?.class;

  if (classId === undefined || detail.isError) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-4 sm:p-8">
        <Link
          to="/hope-school-rep/classes"
          className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-brand-700"
        >
          <ChevronLeft className="size-4" />
          {tr("hopeRep:classesTitle")}
        </Link>
        <ErrorState
          error={
            detail.isError
              ? normalizeApiError(detail.error)
              : { message: tr("hopeRep:classNotFound") }
          }
          onRetry={detail.isError ? () => void detail.refetch() : undefined}
        />
      </div>
    );
  }
  if (!card || !detail.data) {
    return (
      <div className="p-8">
        <LoadingState label={tr("hopeRep:classLoading")} />
      </div>
    );
  }

  const counted = sessions.filter((s) => s.status !== "Cancelled");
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
      count: counted.length,
    },
    {
      mode: "materials",
      label: tr("hopeRep:viewMaterials"),
      icon: Folder,
      count: materials.data?.length,
    },
    {
      mode: "assignments",
      label: tr("hopeRep:viewAssignments"),
      icon: BookOpen,
      count: assignments.data?.length,
    },
    {
      mode: "results",
      label: tr("hopeRep:viewResults"),
      icon: BarChart3,
      count: card.hopeStudents,
    },
  ];

  const index = sessions.findIndex((s) => s.sessionId === sessionId);
  const slot = index >= 0 ? sessions[index] : undefined;
  const previous = index > 0 ? sessions[index - 1] : undefined;
  const next =
    index >= 0 && index < sessions.length - 1 ? sessions[index + 1] : undefined;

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
                to="/hope-school-rep/classes"
                aria-label={tr("hopeRep:classesTitle")}
                className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
                {tr("hopeRep:classesTitle")}
              </Link>
              <span aria-hidden="true">/</span>
              <span className="truncate">{card.courseName}</span>
            </div>
            <ClassSwitcher
              userId={user?.id}
              classId={card.classId}
              className={card.className}
              onSelect={openClass}
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
                <Users className="size-4" />
                {tr("hopeRep:classSizeValue", {
                  active: card.activeEnrollments,
                  capacity: card.capacity,
                })}
              </span>
              <span className="text-xs text-ink-muted">
                {tr("hopeRep:hopeCount", { count: card.hopeStudents })}
              </span>
            </ClassSwitcher>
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
            <button
              type="button"
              onClick={() => void exportClass()}
              disabled={exporting}
              aria-label={tr("hopeRep:exportClass")}
              title={tr("hopeRep:exportClass")}
              className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-line bg-white px-3 text-xs font-semibold text-ink shadow-2xs hover:border-brand-300 hover:text-brand-700 disabled:opacity-50"
            >
              <Download className="size-4" />
              <span className="hidden sm:inline">
                {exporting
                  ? tr("hopeRep:exporting")
                  : tr("hopeRep:exportClass")}
              </span>
            </button>
          </div>
        </div>
      </header>

      <div className="flex w-full min-w-0 flex-1 flex-col bg-transparent">
        {view === "results" ? (
          <ViewShell
            title={tr("hopeRep:classResultsTitle")}
            description={tr("hopeRep:classResultsIntro")}
            action={
              <Button
                size="sm"
                variant="secondary"
                icon={RotateCcw}
                disabled={detail.isFetching || assignments.isFetching}
                onClick={() => {
                  void detail.refetch();
                  void assignments.refetch();
                }}
              >
                {tr("hopeRep:matrixRefresh")}
              </Button>
            }
          >
            <ClassOverviewPanel
              report={detail.data.report}
              actions={actions}
              assignments={{
                data: assignments.data,
                isPending: assignments.isPending,
                isError: assignments.isError,
                error: assignments.error,
                onRetry: () => void assignments.refetch(),
              }}
            />
          </ViewShell>
        ) : null}

        {view === "materials" ? (
          materials.isError ? (
            <div className="p-6">
              <ErrorState
                error={normalizeApiError(materials.error)}
                onRetry={() => void materials.refetch()}
              />
            </div>
          ) : materials.data ? (
            <ClassMaterialsView
              classId={card.classId}
              materials={materials.data}
            />
          ) : (
            <div className="p-6">
              <LoadingState label={tr("hopeRep:loadingMaterials")} />
            </div>
          )
        ) : null}

        {view === "assignments" ? (
          assignments.isError ? (
            <div className="p-6">
              <ErrorState
                error={normalizeApiError(assignments.error)}
                onRetry={() => void assignments.refetch()}
              />
            </div>
          ) : assignments.data ? (
            <ClassAssignmentsView assignments={assignments.data} />
          ) : (
            <div className="p-6">
              <LoadingState label={tr("hopeRep:loadingAssignments")} />
            </div>
          )
        ) : null}

        {view === "session" ? (
          <>
            {!railOpen && sessions.length > 0 ? (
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
            {sessionsKnown && sessions.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title={tr("hopeRep:noLessonsYet")}
                  description={tr("hopeRep:classesIntro")}
                />
              </div>
            ) : (
              <div className="mx-4 mb-5 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
                <SessionSlotList
                  sessions={sessions}
                  selectedId={sessionId}
                  now={now}
                  open={railOpen}
                  onToggle={setRailOpen}
                  onSelect={openSession}
                  onPreview={(id) =>
                    void queryClient.prefetchQuery(
                      classSessionQuery(user?.id, card.classId, id),
                    )
                  }
                />
                <div className="flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-white">
                  {session.isError ? (
                    <div className="p-6">
                      <ErrorState
                        error={normalizeApiError(session.error)}
                        onRetry={() => void session.refetch()}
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
                      <SessionView
                        classId={card.classId}
                        session={session.data}
                        slot={slot}
                        total={sessions.length}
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

      {studentTarget ? (
        <Suspense fallback={null}>
          <ReportStudentModal
            target={studentTarget}
            onClose={() => setStudentTarget(null)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
