import { mentorStatus, mentorText } from "@/features/mentor/i18n";

import { getLocale, getLanguage, useTranslation } from "@/shared/i18n";

import { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Video,
  BookOpen,
  RotateCcw,
  Folder,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ChevronDown,
  ChevronsUpDown,
  Check,
  Users,
  Search,
  BarChart3,
  MessageSquare,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { sessionsApi } from "@/features/sessions/api/sessionsApi";
import { assignmentsApi } from "@/features/assignments/api/assignmentsApi";
import { materialsApi } from "@/features/materials/api/materialsApi";
import type { SessionStatus } from "@/features/sessions/types";
import {
  ClassMasterPanel,
  type WorkspaceViewMode,
} from "../components/ClassMasterPanel";
import { ClassAssignmentsView } from "../components/ClassAssignmentsView";
import { ClassMaterialsView } from "../components/ClassMaterialsView";
import { ClassResultsView } from "../components/ClassResultsView";
import { MentorClassQaView } from "@/features/class-messages/components/MentorClassQaView";
import { classMessagesApi } from "@/features/class-messages/api/classMessagesApi";
import { PhinPageContextBridge } from "@/features/phin-dock/PhinDockProvider";
import { SessionOverviewTab } from "../components/SessionOverviewTab";
import { SessionMaterialsTab } from "../components/SessionMaterialsTab";
import { SessionExercisesTab } from "../components/SessionExercisesTab";
import { SessionStudentsTab } from "../components/SessionStudentsTab";
import { Badge, Button } from "@/components/ui";
import {
  SkeletonState,
  EmptyState,
  ErrorState,
} from "@/components/common/AsyncStates";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";
import { initialSession, sessionPhase } from "../utils/sessionWorkflow";

type SessionTab = "overview" | "materials" | "exercises" | "students";

function formatSlotDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function formatSlotTime(startTime?: string, endTime?: string): string {
  if (!startTime) return "";
  const s = startTime.slice(0, 5);
  const e = endTime ? endTime.slice(0, 5) : "";
  return e ? `${s}–${e}` : s;
}

/** A slot left as Upcoming after its Vietnam end time has passed is shown as ended, not upcoming. */
function sessionHasEnded(session: {
  status: string;
  sessionDate: string;
  endTime: string;
}) {
  if (session.status !== "Upcoming") return false;
  const end = Date.parse(
    `${session.sessionDate}T${session.endTime.slice(0, 8).padEnd(8, ":00")}+07:00`,
  );
  return Number.isFinite(end) && end <= Date.now();
}

export default function TeachingWorkspacePage() {
  useTranslation("mentor");
  const { t: tQa } = useTranslation("classQa");
  const queryClient = useQueryClient();
  const { classId: paramClassId, sessionId: paramSessionId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const workspaceRef = useRef<HTMLDivElement>(null);

  // URL State
  const viewParam = searchParams.get("view");
  const activeTabParam = searchParams.get("tab");

  const activeView: WorkspaceViewMode =
    viewParam === "assignments" ||
    viewParam === "materials" ||
    viewParam === "results" ||
    viewParam === "messages"
      ? viewParam
      : "session";
  const initialQaStudentId = Number(searchParams.get("studentId")) || null;
  const sessionActiveTab: SessionTab =
    activeTabParam === "exercises" ||
    activeTabParam === "materials" ||
    activeTabParam === "students"
      ? activeTabParam
      : "overview";

  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    SessionStatus | ""
  >("");
  const [sessionPage, setSessionPage] = useState(1);
  const [classPage, setClassPage] = useState(1);
  const [isSlotsOpen, setIsSlotsOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 900px)").matches,
  );

  // Class Switcher Dropdown State
  const [classSwitcherOpen, setClassSwitcherOpen] = useState(false);
  const [classSearch, setClassSearch] = useState("");
  const classSwitcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        classSwitcherRef.current &&
        !classSwitcherRef.current.contains(event.target as Node)
      ) {
        setClassSwitcherOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setClassSwitcherOpen(false);
      }
    };
    window.addEventListener("pointerdown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const handleToggleSlots = useCallback(
    (open?: boolean) => {
      setIsSlotsOpen((prev) => (open !== undefined ? open : !prev));
    },
    [setIsSlotsOpen],
  );

  // 1. Fetch Mentor Classes
  const {
    data: classesPage,
    isLoading: loadingClasses,
    isError: isClassesError,
    error: classesError,
    refetch: refetchClasses,
  } = useQuery({
    queryKey: ["mentor-classes", user?.id, "non-cancelled-count"],
    queryFn: () =>
      classesApi.list({
        pageNumber: 1,
        pageSize: 20,
      }),
    enabled: !!user?.id,
  });

  const classes = useMemo(() => classesPage?.items || [], [classesPage]);
  const switcher = useQuery({
    queryKey: [
      "mentor-class-switcher",
      user?.id,
      classPage,
      classSearch.trim(),
    ],
    queryFn: ({ signal }) =>
      classesApi.list(
        {
          pageNumber: classPage,
          pageSize: 20,
          search: classSearch.trim() || undefined,
        },
        { signal },
      ),
    enabled: !!user?.id && classSwitcherOpen,
  });
  const filteredClasses = switcher.data?.items ?? [];
  const selectedClassId = paramClassId
    ? Number(paramClassId)
    : (classes[0]?.id ?? null);

  // Fallback query if classId in URL is not among the loaded classes list
  const directClassResource = useQuery({
    queryKey: ["class-direct", selectedClassId],
    queryFn: () => classesApi.get(selectedClassId!),
    enabled: !!selectedClassId,
  });
  const directClass = directClassResource.data;

  const currentClass = useMemo(
    () => directClass || classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId, directClass],
  );

  // Reset session page when switching class or filter without cascading render effect
  const [prevFilterKey, setPrevFilterKey] = useState(
    () => `${selectedClassId}-${sessionStatusFilter}`,
  );
  const currentFilterKey = `${selectedClassId}-${sessionStatusFilter}`;
  if (prevFilterKey !== currentFilterKey) {
    setPrevFilterKey(currentFilterKey);
    setSessionPage(1);
  }

  // 2. Fetch Sessions for selected class
  const {
    data: allSessions,
    isLoading: loadingSessions,
    isError: isSessionsError,
    error: sessionsError,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: ["class-sessions", selectedClassId, "all", "non-cancelled"],
    queryFn: ({ signal }) =>
      sessionsApi.listAll(
        { classId: selectedClassId!, excludeCancelled: true },
        { signal },
      ),
    enabled: !!selectedClassId,
  });
  const { data: qaThreads } = useQuery({
    queryKey: ["class-message-threads", selectedClassId],
    queryFn: ({ signal }) =>
      classMessagesApi.getThreads(selectedClassId!, signal),
    enabled: !!selectedClassId,
    staleTime: 30_000,
  });
  const qaUnreadCount = useMemo(
    () => (qaThreads ?? []).reduce((sum, item) => sum + item.unreadCount, 0),
    [qaThreads],
  );
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const availableSessions = useMemo(
    () =>
      (allSessions ?? []).filter((session) => session.status !== "Cancelled"),
    [allSessions],
  );
  const completedCount = availableSessions.filter(
    (session) => sessionPhase(session, clock) === "after",
  ).length;
  const filteredSessions = availableSessions.filter(
    (session) =>
      !sessionStatusFilter ||
      (sessionStatusFilter === "Done"
        ? sessionPhase(session, clock) === "after"
        : sessionPhase(session, clock) !== "after"),
  );
  const totalSessionPages = Math.max(
    1,
    Math.ceil(filteredSessions.length / 10),
  );
  const sessionsData = allSessions
    ? {
        items: filteredSessions.slice((sessionPage - 1) * 10, sessionPage * 10),
        totalCount: filteredSessions.length,
        totalPages: totalSessionPages,
        pageNumber: sessionPage,
        pageSize: 10,
      }
    : undefined;
  const sessions = sessionsData?.items ?? [];
  if (sessionPage > totalSessionPages) setSessionPage(totalSessionPages);
  const selectedSessionId = paramSessionId
    ? Number(paramSessionId)
    : (initialSession(filteredSessions, clock)?.id ?? null);
  const routeIndex = selectedSessionId
    ? filteredSessions.findIndex((session) => session.id === selectedSessionId)
    : -1;
  const [alignedRoute, setAlignedRoute] = useState("");
  const routeKey = `${selectedClassId}:${selectedSessionId}:${routeIndex}`;
  if (routeIndex >= 0 && alignedRoute !== routeKey) {
    setAlignedRoute(routeKey);
    setSessionPage(Math.floor(routeIndex / 10) + 1);
  }
  // Pin the initial choice in the URL so refresh/tab changes do not select another lesson.
  useEffect(() => {
    if (paramSessionId || !selectedSessionId || activeView !== "session")
      return;
    const params = new URLSearchParams(searchParams);
    params.set("view", "session");
    params.set("tab", sessionActiveTab);
    navigate(
      `/mentor/classes/${selectedClassId}/sessions/${selectedSessionId}?${params}`,
      { replace: true },
    );
  }, [
    paramSessionId,
    selectedSessionId,
    selectedClassId,
    activeView,
    sessionActiveTab,
    searchParams,
    navigate,
  ]);

  // 3. Fetch active session details when in session view
  const {
    data: activeSession,
    isLoading: loadingActiveSession,
    error: activeSessionError,
    refetch: refetchActiveSession,
  } = useQuery({
    queryKey: ["session-detail", selectedSessionId],
    queryFn: () => sessionsApi.get(selectedSessionId!),
    enabled: !!selectedSessionId,
    // The class's session list carries the same session DTO, so the lesson opens at once from that row
    // while its own request refreshes it.
    placeholderData: () =>
      allSessions?.find((session) => session.id === selectedSessionId),
  });

  // 4. Fetch Assignment and Material Summary counts for the class
  const { data: assignmentSummary, refetch: refetchAssignments } = useQuery({
    queryKey: ["class-assignment-count", selectedClassId],
    queryFn: () =>
      assignmentsApi.list({
        classId: selectedClassId!,
        pageNumber: 1,
        pageSize: 1,
      }),
    enabled: !!selectedClassId,
  });

  const { data: materialSummary, refetch: refetchMaterials } = useQuery({
    queryKey: ["class-material-count", selectedClassId],
    queryFn: ({ signal }) =>
      materialsApi.list(
        selectedClassId!,
        { pageNumber: 1, pageSize: 1 },
        { signal },
      ),
    enabled: !!selectedClassId,
  });

  const sessionMaterials = useQuery({
    queryKey: ["session-materials", selectedSessionId],
    queryFn: ({ signal }) =>
      sessionsApi.materials(selectedSessionId!, { signal }),
    enabled: !!selectedSessionId && activeView === "session",
  });
  const sessionAssignments = useQuery({
    queryKey: [
      "assignments",
      "session-summary",
      selectedClassId,
      selectedSessionId,
    ],
    queryFn: ({ signal }) =>
      assignmentsApi.list(
        {
          classId: selectedClassId!,
          sessionId: selectedSessionId!,
          pageNumber: 1,
          pageSize: 1,
        },
        { signal },
      ),
    enabled:
      !!selectedClassId && !!selectedSessionId && activeView === "session",
  });
  const openAdjacentSession = (direction: -1 | 1) => {
    const index = availableSessions.findIndex(
      (session) => session.id === selectedSessionId,
    );
    const next = availableSessions[index + direction];
    if (!next) return;
    setSessionStatusFilter("");
    setSessionPage(Math.floor((index + direction) / 10) + 1);
    handleSelectSession(next.id);
  };
  // Refresh all workspace queries
  const handleRefreshAll = () => {
    for (const prefix of [
      "class-assignments",
      "class-materials",
      "assignments",
      "session-materials",
      "attendance-summary",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [prefix] });
    }
    void refetchClasses();
    void directClassResource.refetch();
    void queryClient.invalidateQueries({
      queryKey: ["class-sessions", selectedClassId],
    });
    void refetchAssignments();
    void refetchMaterials();
    if (selectedSessionId) {
      void queryClient.invalidateQueries({
        queryKey: ["session-detail", selectedSessionId],
      });
    }
  };

  // Navigation handlers
  const handleSelectClass = (newClassId: number) => {
    workspaceRef.current?.scrollTo({ top: 0 });
    setClassSwitcherOpen(false);
    setSessionStatusFilter("");
    setSessionPage(1);
    setIsSlotsOpen(window.matchMedia("(min-width: 900px)").matches);
    navigate(`/mentor/classes/${newClassId}?view=session&tab=overview`);
  };

  const handleSelectView = (mode: WorkspaceViewMode) => {
    workspaceRef.current?.scrollTo({ top: 0 });
    if (mode === "session") {
      setIsSlotsOpen(window.matchMedia("(min-width: 900px)").matches);
      const targetSessionId = selectedSessionId || sessions[0]?.id;
      if (targetSessionId) {
        navigate(
          `/mentor/classes/${selectedClassId}/sessions/${targetSessionId}?view=session&tab=${sessionActiveTab}`,
        );
      } else {
        navigate(`/mentor/classes/${selectedClassId}?view=session`);
      }
    } else {
      navigate(`/mentor/classes/${selectedClassId}?view=${mode}`);
    }
  };

  const handleSelectSession = (sessionId: number) => {
    workspaceRef.current?.scrollTo({ top: 0 });
    if (!window.matchMedia("(min-width: 900px)").matches) setIsSlotsOpen(false);
    navigate(
      `/mentor/classes/${selectedClassId}/sessions/${sessionId}?view=session&tab=${sessionActiveTab}`,
    );
  };

  const handleSessionPageChange = (page: number) => {
    setSessionPage(page);
    workspaceRef.current?.scrollTo({ top: 0 });
    // Paging starts with the first slot of the requested page, never an extra
    // selected row from the previous page. Direct session links remain valid.
    const firstOnPage = filteredSessions[(page - 1) * 10];
    if (firstOnPage) {
      navigate(
        `/mentor/classes/${selectedClassId}/sessions/${firstOnPage.id}?view=session&tab=${sessionActiveTab}`,
        { replace: true },
      );
    }
  };

  const handleSessionStatusChange = (status: SessionStatus | "") => {
    setSessionStatusFilter(status);
    const target = initialSession(
      availableSessions.filter(
        (session) =>
          !status ||
          (status === "Done"
            ? sessionPhase(session, clock) === "after"
            : sessionPhase(session, clock) !== "after"),
      ),
      clock,
    );
    navigate(
      target
        ? `/mentor/classes/${selectedClassId}/sessions/${target.id}?view=session&tab=${sessionActiveTab}`
        : `/mentor/classes/${selectedClassId}?view=session&tab=${sessionActiveTab}`,
      { replace: true },
    );
  };

  const handleSetSessionTab = (tab: SessionTab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", tab);
    nextParams.set("view", "session");
    setSearchParams(nextParams, { replace: true });
  };

  if (isClassesError) {
    return (
      <div className="p-8 max-w-lg mx-auto">
        <ErrorState
          error={normalizeApiError(
            classesError,
            mentorText("unableToLoadAssignedClasses"),
          )}
          onRetry={() => void refetchClasses()}
        />
      </div>
    );
  }

  if (loadingClasses && !classes.length && !classSwitcherOpen) {
    return (
      <div className="p-8">
        <SkeletonState />
      </div>
    );
  }

  if (paramClassId && !currentClass) {
    return (
      <div className="mx-auto w-full max-w-lg space-y-4 p-4 sm:p-8">
        <Button variant="outline" onClick={() => navigate("/mentor/classes")}>
          {mentorText("backToMyClasses")}{" "}
        </Button>
        {directClassResource.isLoading ? (
          <SkeletonState />
        ) : (
          <ErrorState
            error={normalizeApiError(
              directClassResource.error,
              mentorText("unableToLoadThisClass"),
            )}
            onRetry={() => void directClassResource.refetch()}
          />
        )}
      </div>
    );
  }

  if (
    !loadingClasses &&
    classes.length === 0 &&
    !paramClassId &&
    !classSearch.trim()
  ) {
    return (
      <div className="p-8 max-w-lg mx-auto">
        <EmptyState
          title={mentorText("noClassesAssigned")}
          description={mentorText(
            "youAreCurrentlyNotAssignedAsAMentorToAnyClassesPlease",
          )}
        />
      </div>
    );
  }

  // Determine current active slot index
  const activeSessionIndex = sessions.findIndex(
    (s) => s.id === activeSession?.id,
  );
  const activeSlotIndex =
    activeSession?.classSessionNumber ??
    (activeSessionIndex >= 0 && !sessionStatusFilter
      ? (sessionPage - 1) * 10 + activeSessionIndex + 1
      : null);
  const classSessionCount =
    directClass?.nonCancelledSessionsCount ?? currentClass?.sessionsCount;
  const slotCount =
    classSessionCount ??
    (!sessionStatusFilter ? sessionsData?.totalCount : undefined);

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
              <button
                type="button"
                onClick={() => navigate("/mentor/classes")}
                aria-label={mentorText("backToMyClasses")}
                className="inline-flex min-h-6 shrink-0 items-center gap-1 hover:text-brand-700"
              >
                <ChevronLeft className="size-4" />
                {mentorText("classes")}{" "}
              </button>
              <span aria-hidden="true">/</span>
              <span className="truncate">{currentClass?.courseName}</span>
            </div>
            <div
              className="relative flex min-w-0 flex-wrap items-center gap-3"
              ref={classSwitcherRef}
            >
              <h1 className="min-w-0 break-words text-xl font-semibold text-ink">
                {currentClass?.name || mentorText("classWorkspace")}
              </h1>
              <button
                type="button"
                onClick={() => setClassSwitcherOpen(!classSwitcherOpen)}
                aria-label={mentorText("changeClassNamed", {
                  name: currentClass?.name || mentorText("selectAClass"),
                })}
                aria-expanded={classSwitcherOpen}
                aria-controls="workspace-class-switcher"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-white"
              >
                <ChevronsUpDown className="size-4" />
              </button>
              {/* Class Switcher Popover */}
              {classSwitcherOpen && (
                <div
                  id="workspace-class-switcher"
                  className="absolute left-0 top-full mt-1.5 w-72 max-w-[calc(100vw-32px)] sm:w-80 rounded-xl border border-line/90 bg-white p-2 shadow-xl ring-1 ring-slate-900/5 z-50 animate-in fade-in zoom-in-95 duration-150"
                >
                  <div className="px-2 py-1 text-xs font-semibold text-ink-3 flex items-center justify-between">
                    <span>
                      {mentorText("assignedClasses2", {
                        count:
                          switcher.data?.totalCount ??
                          classesPage?.totalCount ??
                          0,
                      })}
                    </span>
                    <span className="text-xs text-brand-700 font-semibold">
                      {mentorText("switch")}{" "}
                    </span>
                  </div>

                  {(classSearch || (classesPage?.totalCount ?? 0) > 4) && (
                    <div className="px-1 pb-1.5">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-ink-3" />
                        <input
                          type="text"
                          placeholder={mentorText("filterClasses")}
                          value={classSearch}
                          onChange={(e) => {
                            setClassSearch(e.target.value);
                            setClassPage(1);
                          }}
                          aria-label={mentorText("searchAssignedClasses")}
                          className="w-full pl-7 pr-2 py-1 text-xs rounded-lg border border-line bg-surface-2 focus:bg-white focus:outline-none focus:ring-1 focus:ring-brand-500"
                        />
                      </div>
                    </div>
                  )}

                  <div className="max-h-56 overflow-y-auto space-y-1 p-0.5">
                    {switcher.isLoading && <SkeletonState />}
                    {switcher.error && (
                      <ErrorState
                        error={normalizeApiError(switcher.error)}
                        onRetry={() => void switcher.refetch()}
                      />
                    )}
                    {!switcher.isLoading &&
                      !switcher.error &&
                      filteredClasses.length === 0 && (
                        <p className="p-2 text-xs text-ink-muted">
                          {mentorText("noMatchingClasses2")}{" "}
                        </p>
                      )}
                    {filteredClasses.map((c) => {
                      const isSelected = c.id === currentClass?.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleSelectClass(c.id)}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 p-3 rounded-xl text-left text-sm transition-colors cursor-pointer",
                            isSelected
                              ? "bg-brand-50/90 text-brand-950 font-bold border border-brand-200/80 shadow-2xs"
                              : "hover:bg-slate-50 text-ink-2 hover:text-ink border border-transparent",
                          )}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={cn(
                                "w-1.5 h-1.5 rounded-full shrink-0",
                                c.status === "InProgress"
                                  ? "bg-emerald-500 ring-2 ring-emerald-100"
                                  : "bg-amber-500",
                              )}
                            />
                            <div className="truncate">
                              <div className="font-semibold text-ink leading-tight truncate">
                                {c.name}
                              </div>
                              <div className="text-xs text-ink-muted truncate leading-tight mt-0.5">
                                {c.courseName}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-xs font-medium text-ink-3 bg-surface-2 px-1.5 py-0.2 rounded border border-line/60">
                              {c.activeEnrollmentsCount || 0}
                            </span>
                            {isSelected && (
                              <Check className="w-3 h-3 text-brand-700" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {(switcher.data?.totalPages ?? 1) > 1 && (
                    <nav
                      aria-label={mentorText("classPages")}
                      className="flex items-center justify-between gap-2 border-t border-line pt-2 text-xs"
                    >
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={switcher.isFetching || classPage <= 1}
                        onClick={() => setClassPage((page) => page - 1)}
                      >
                        {mentorText("previousClasses")}{" "}
                      </Button>
                      <span>
                        {classPage} / {switcher.data?.totalPages}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={
                          switcher.isFetching ||
                          classPage >= (switcher.data?.totalPages ?? 1)
                        }
                        onClick={() => setClassPage((page) => page + 1)}
                      >
                        {mentorText("nextClasses")}{" "}
                      </Button>
                    </nav>
                  )}
                </div>
              )}
              {currentClass?.activeEnrollmentsCount !== undefined && (
                <span className="hidden items-center gap-1.5 text-xs text-ink-muted sm:inline-flex">
                  <Users className="size-4" />
                  {currentClass.activeEnrollmentsCount} /{" "}
                  {currentClass.capacity} {mentorText("students")}{" "}
                </span>
              )}
            </div>
          </div>
          <div className="flex min-w-0 max-w-full items-center gap-2">
            <nav
              aria-label={mentorText("classWorkspace")}
              className="flex min-w-0 items-center gap-1 rounded-xl border border-line bg-white p-1"
            >
              {(
                [
                  {
                    mode: "session",
                    label: mentorText("slots"),
                    icon: Calendar,
                    count:
                      (currentClass &&
                      "nonCancelledSessionsCount" in currentClass &&
                      typeof currentClass.nonCancelledSessionsCount === "number"
                        ? currentClass.nonCancelledSessionsCount
                        : currentClass?.sessionsCount) ??
                      sessionsData?.totalCount ??
                      sessions.length,
                  },
                  {
                    mode: "materials",
                    label: mentorText("materials"),
                    icon: Folder,
                    count: materialSummary?.totalCount ?? 0,
                  },
                  {
                    mode: "assignments",
                    label: mentorText("assignments"),
                    icon: BookOpen,
                    count: assignmentSummary?.totalCount ?? 0,
                  },
                  {
                    mode: "results",
                    label: mentorText("resultsNav"),
                    icon: BarChart3,
                    count: currentClass?.activeEnrollmentsCount ?? 0,
                  },
                  {
                    mode: "messages",
                    label: tQa("mentorInboxTitle"),
                    icon: MessageSquare,
                    count: qaUnreadCount,
                  },
                ] as const
              ).map(({ mode, label, icon: Icon, count }) => (
                <button
                  type="button"
                  key={mode}
                  onClick={() => handleSelectView(mode)}
                  aria-current={activeView === mode ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-9 min-w-0 items-center gap-2 rounded-lg px-2 text-xs transition-colors sm:px-3",
                    activeView === mode
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "text-ink-muted hover:bg-slate-100",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{label}</span>
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      activeView !== mode && "hidden sm:inline",
                    )}
                  >
                    {count}
                  </span>
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={handleRefreshAll}
              aria-label={mentorText("refreshWorkspaceData")}
              title={mentorText("refreshWorkspaceData")}
              className="hidden size-10 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-brand-100 sm:inline-flex"
            >
              <RotateCcw className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {/* ========================================================= */}

      {/* ========================================================= */}
      {/* 2. FULL-BLEED SEAMLESS WORKSPACE CONTAINER                */}
      {/* ========================================================= */}
      <div className="flex w-full min-w-0 flex-1 flex-col bg-transparent">
        {/* VIEW 1: Full-Width Class Materials */}
        {activeView === "materials" && currentClass && (
          <div className="min-w-0">
            <ClassMaterialsView
              key={currentClass.id}
              currentClass={currentClass}
              isMentor={true}
            />
          </div>
        )}

        {/* VIEW 2: Full-Width Class Assignments */}
        {activeView === "assignments" && currentClass && (
          <div className="min-w-0">
            <ClassAssignmentsView
              key={currentClass.id}
              currentClass={currentClass}
            />
          </div>
        )}

        {/* VIEW: Student results — work, scores, attendance and follow-up flags */}
        {activeView === "results" && currentClass && (
          <div className="min-w-0">
            <ClassResultsView
              key={currentClass.id}
              currentClass={currentClass}
            />
          </div>
        )}

        {/* VIEW: Student Q&A messaging */}
        {activeView === "messages" && currentClass && (
          <div className="min-w-0">
            <MentorClassQaView
              key={currentClass.id}
              classId={currentClass.id}
              initialStudentId={initialQaStudentId}
              sessions={availableSessions}
            />
          </div>
        )}

        {/* VIEW 3: Schedule & Sessions */}
        {activeView === "session" && (
          <>
            {!isSlotsOpen && (sessions.length > 0 || sessionStatusFilter) && (
              <div className="mx-4 mb-4 sm:mx-6 lg:mx-8">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={isSlotsOpen}
                  aria-controls="session-slots"
                  aria-label={mentorText("showSessionSlots")}
                  className="w-full justify-between bg-white lg:w-auto"
                  onClick={() => setIsSlotsOpen(true)}
                >
                  <span className="inline-flex items-center gap-2 text-left">
                    <Calendar className="size-4 shrink-0" />
                    {activeSession
                      ? mentorText("slotWithDate", {
                          number: activeSlotIndex || "",
                          date: formatSlotDate(activeSession.sessionDate),
                        })
                      : mentorText("showSessionSlots")}
                  </span>
                  <span className="inline-flex items-center gap-2 font-normal">
                    {mentorText("change")} <ChevronDown className="size-4" />
                  </span>
                </Button>
              </div>
            )}
            {/* Case 3A: No Sessions Scheduled Yet */}
            {loadingSessions ? (
              <div className="p-6">
                <SkeletonState />
              </div>
            ) : isSessionsError ? (
              <div className="p-6">
                <ErrorState
                  error={normalizeApiError(sessionsError)}
                  onRetry={() => void refetchSessions()}
                />
              </div>
            ) : (sessionsData?.totalCount ?? sessions.length) === 0 &&
              !sessionStatusFilter ? (
              <div className="flex-1 flex items-center justify-center p-6 min-h-0">
                <div className="max-w-md w-full text-center space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 border border-brand-200 text-brand-700 shadow-2xs">
                    <Calendar className="h-6 w-6" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-ink">
                      {mentorText("noSessionSlotsScheduledYetFor")}{" "}
                      {currentClass?.name || mentorText("thisClass")}
                    </h2>
                    <p className="text-xs text-ink-2 leading-relaxed">
                      {mentorText(
                        "theCoordinatorIsCurrentlyOrganizingTheSessionTimetableYouCanPrepareTeaching",
                      )}{" "}
                    </p>
                  </div>

                  {/* Action Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-left">
                    <button
                      type="button"
                      onClick={() => handleSelectView("materials")}
                      className="group flex flex-col p-3 rounded-xl border border-line/80 bg-surface-2 hover:bg-white hover:border-brand-300 hover:shadow-2xs transition-all text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-blue-50 text-brand-700">
                          <Folder className="h-3.5 w-3.5" />
                        </div>
                        <span className="text-[11px] font-bold text-brand-700 group-hover:translate-x-0.5 transition-transform">
                          {mentorText("manage")}{" "}
                        </span>
                      </div>
                      <div className="font-bold text-xs text-ink group-hover:text-brand-900">
                        {mentorText("classMaterials2")}
                        {materialSummary?.totalCount ?? 0})
                      </div>
                      <div className="text-[10px] text-ink-3 mt-0.5 leading-normal">
                        {mentorText("uploadSyllabiSlidesAndFiles")}{" "}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSelectView("assignments")}
                      className="group flex flex-col p-3 rounded-xl border border-line/80 bg-surface-2 hover:bg-white hover:border-accent-500 hover:shadow-2xs transition-all text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-orange-50 text-accent-700">
                          <BookOpen className="h-3.5 w-3.5" />
                        </div>
                        <span className="text-[11px] font-bold text-accent-700 group-hover:translate-x-0.5 transition-transform">
                          {mentorText("manage")}{" "}
                        </span>
                      </div>
                      <div className="font-bold text-xs text-ink group-hover:text-accent-700">
                        {mentorText("assignments2")}
                        {assignmentSummary?.totalCount ?? 0})
                      </div>
                      <div className="text-[10px] text-ink-3 mt-0.5 leading-normal">
                        {mentorText("createHomeworkAndQuizzes")}{" "}
                      </div>
                    </button>
                  </div>

                  <div className="text-[10px] text-ink-3 pt-2 border-t border-line/60">
                    {mentorText(
                      "sessionSlotsAndAttendanceRostersWillAppearHereOnceScheduled",
                    )}{" "}
                  </div>
                </div>
              </div>
            ) : (
              /* Case 3B: Sessions Exist -> Integrated 2-Column Master-Detail Inside ONE Card */
              <div className="mx-4 mb-5 flex min-w-0 flex-col items-start gap-3 sm:mx-5 lg:mx-6 min-[900px]:flex-row">
                {/* Left Column: Integrated Session Slots */}
                <ClassMasterPanel
                  sessionsData={sessionsData}
                  completedCount={completedCount}
                  totalCount={availableSessions.length}
                  now={clock}
                  loadingSessions={loadingSessions}
                  isSessionsError={isSessionsError}
                  onRetrySessions={() => void refetchSessions()}
                  selectedSessionId={selectedSessionId}
                  onSelectSession={handleSelectSession}
                  sessionStatusFilter={sessionStatusFilter}
                  onStatusFilterChange={handleSessionStatusChange}
                  sessionPage={sessionPage}
                  onSessionPageChange={handleSessionPageChange}
                  isSlotsOpen={isSlotsOpen}
                  onToggleSlots={handleToggleSlots}
                />

                {/* Right Column: Integrated Session Detail Area */}
                <div className="flex w-full min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-white">
                  {sessions.length === 0 && sessionStatusFilter ? (
                    <div className="p-6">
                      <EmptyState
                        title={mentorText("noSessionsMatchThisStatus")}
                        description={mentorText(
                          "chooseAnotherStatusToSeeTheClassSchedule",
                        )}
                      />
                      <Button
                        variant="secondary"
                        onClick={() => handleSessionStatusChange("")}
                      >
                        {mentorText("clearStatusFilter")}{" "}
                      </Button>
                    </div>
                  ) : activeSession &&
                    activeSession.classId !== selectedClassId ? (
                    <div className="p-6">
                      <ErrorState
                        error={{
                          message: mentorText(
                            "thisSessionDoesNotBelongToTheSelectedClassChooseASession",
                          ),
                        }}
                      />
                    </div>
                  ) : activeSession?.status === "Cancelled" ? (
                    <div className="p-6">
                      <EmptyState
                        title={mentorText("thisSessionWasCancelled")}
                        description={mentorText(
                          "chooseAnAvailableSlotFromTheClassScheduleCancelledSessionsAreKept",
                        )}
                      />
                      <Button
                        variant="outline"
                        onClick={() =>
                          navigate(
                            `/mentor/classes/${selectedClassId}?view=session`,
                          )
                        }
                      >
                        {mentorText("backToClassSchedule")}{" "}
                      </Button>
                    </div>
                  ) : activeSession ? (
                    <div className="flex min-w-0 flex-1 flex-col">
                      {/* Session Top Bar */}
                      <div className="shrink-0 bg-white px-4 pt-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="flex w-full min-w-0 items-start gap-3 sm:w-auto sm:flex-1">
                            <div
                              aria-hidden="true"
                              className="flex h-12 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-brand-50 text-brand-800 sm:h-12 sm:w-11"
                            >
                              <strong className="text-2xl font-semibold leading-7">
                                {Number(activeSession.sessionDate.slice(8, 10))}
                              </strong>
                              <span className="text-xs font-medium">
                                {getLanguage() === "vi"
                                  ? `T${Number(activeSession.sessionDate.slice(5, 7))}`
                                  : new Date(
                                      `${activeSession.sessionDate}T00:00:00Z`,
                                    )
                                      .toLocaleDateString(getLocale(), {
                                        month: "short",
                                        timeZone: "UTC",
                                      })
                                      .toUpperCase()}
                              </span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="text-xs font-medium text-ink-muted">
                                  {activeSlotIndex
                                    ? mentorText("selectedSlotPosition", {
                                        number: String(
                                          activeSlotIndex,
                                        ).padStart(2, "0"),
                                        total: slotCount
                                          ? ` / ${slotCount}`
                                          : "",
                                      })
                                    : mentorText("selectedSession2")}
                                </span>
                                <Badge
                                  tone={
                                    sessionPhase(activeSession, clock) ===
                                    "after"
                                      ? "success"
                                      : sessionPhase(activeSession, clock) ===
                                          "during"
                                        ? "info"
                                        : "warning"
                                  }
                                  className="text-xs font-medium"
                                >
                                  {sessionPhase(activeSession, clock) ===
                                  "during"
                                    ? mentorText("workflowLive")
                                    : sessionHasEnded(activeSession)
                                      ? mentorText("ended")
                                      : mentorStatus(activeSession.status)}
                                </Badge>
                              </div>
                              <h2 className="break-words text-lg font-semibold text-ink">
                                {activeSession.title ||
                                  new Date(
                                    `${activeSession.sessionDate}T00:00:00Z`,
                                  ).toLocaleDateString(getLocale(), {
                                    weekday: "long",
                                    day: "numeric",
                                    month: "long",
                                    timeZone: "UTC",
                                  })}
                              </h2>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
                                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                                  <Clock className="size-4" />
                                  {formatSlotTime(
                                    activeSession.startTime,
                                    activeSession.endTime,
                                  )}
                                </span>
                                <span className="inline-flex min-w-0 items-center gap-1.5 text-xs">
                                  <Users className="size-3.5 shrink-0" />
                                  {activeSession.mentorName || "—"}
                                </span>
                                <span className="inline-flex items-center gap-1.5 text-xs">
                                  <Video className="size-3.5 shrink-0" />
                                  {mentorText(
                                    activeSession.meetingLink
                                      ? "workflowOnlineReady"
                                      : "workflowOnlineMissing",
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={mentorText("workflowPrevious")}
                              disabled={
                                availableSessions.findIndex(
                                  (session) => session.id === activeSession.id,
                                ) <= 0
                              }
                              onClick={() => openAdjacentSession(-1)}
                              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
                            >
                              <ChevronLeft className="size-4" />
                            </button>
                            <button
                              type="button"
                              aria-label={mentorText("workflowNext")}
                              disabled={
                                availableSessions.findIndex(
                                  (session) => session.id === activeSession.id,
                                ) >=
                                availableSessions.length - 1
                              }
                              onClick={() => openAdjacentSession(1)}
                              className="grid size-8 place-items-center rounded-lg border border-line text-ink-muted hover:bg-slate-50 disabled:opacity-35"
                            >
                              <ChevronRight className="size-4" />
                            </button>
                            <Button
                              size="sm"
                              icon={ClipboardCheck}
                              onClick={() => handleSetSessionTab("students")}
                            >
                              {mentorText("attendance")}
                            </Button>
                          </div>
                        </div>

                        {/* Session Sub-Tabs Bar */}
                        <nav
                          aria-label={mentorText("sessionWorkspace")}
                          className="mt-3 flex min-w-0 items-center gap-4 overflow-x-auto sm:gap-6"
                        >
                          {(
                            [
                              {
                                tab: "overview",
                                label: mentorText("overview"),
                              },
                              {
                                tab: "students",
                                label: mentorText("attendance"),
                              },
                              {
                                tab: "exercises",
                                label: mentorText("quizzesExercises2"),
                              },
                              {
                                tab: "materials",
                                label: mentorText("materials"),
                              },
                            ] as const
                          ).map(({ tab, label }) => (
                            <button
                              key={tab}
                              type="button"
                              onClick={() => handleSetSessionTab(tab)}
                              aria-current={
                                sessionActiveTab === tab ? "page" : undefined
                              }
                              className={cn(
                                "min-h-9 shrink-0 whitespace-nowrap border-b-2 text-xs font-medium transition-colors",
                                sessionActiveTab === tab
                                  ? "border-brand-600 text-brand-700"
                                  : "border-transparent text-ink-muted hover:text-ink",
                              )}
                            >
                              {tab === "exercises" ? (
                                <>
                                  <span className="sm:hidden">
                                    {mentorText("exercises")}
                                  </span>
                                  <span className="hidden sm:inline">
                                    {label}
                                  </span>
                                </>
                              ) : (
                                label
                              )}
                              {tab !== "overview" && (
                                <span
                                  aria-hidden="true"
                                  className="ml-1 rounded bg-brand-50 px-1 text-[10px] tabular-nums"
                                >
                                  {tab === "students"
                                    ? (currentClass?.activeEnrollmentsCount ??
                                      0)
                                    : tab === "materials"
                                      ? (sessionMaterials.data?.length ?? "—")
                                      : (sessionAssignments.data?.totalCount ??
                                        "—")}
                                </span>
                              )}
                            </button>
                          ))}
                        </nav>
                      </div>

                      {/* Sub-Tab Content Area */}
                      <div className="min-w-0 p-4">
                        {sessionActiveTab === "overview" && (
                          <SessionOverviewTab
                            key={activeSession.id}
                            session={activeSession}
                            isSessionMentor={
                              activeSession.mentorId === user?.id
                            }
                            onSessionUpdated={() => {
                              void queryClient.invalidateQueries({
                                queryKey: ["sessions"],
                              });
                              void queryClient.invalidateQueries({
                                queryKey: ["class-sessions", selectedClassId],
                              });
                              void queryClient.invalidateQueries({
                                queryKey: ["session-detail", activeSession.id],
                              });
                            }}
                          />
                        )}
                        {sessionActiveTab === "materials" && currentClass && (
                          <SessionMaterialsTab
                            key={activeSession.id}
                            classId={currentClass.id}
                            sessionId={activeSession.id}
                            isSessionMentor={
                              activeSession.mentorId === user?.id
                            }
                          />
                        )}
                        {sessionActiveTab === "exercises" && currentClass && (
                          <SessionExercisesTab
                            key={activeSession.id}
                            classId={currentClass.id}
                            sessionId={activeSession.id}
                            sessionTitle={activeSession.title}
                          />
                        )}
                        {sessionActiveTab === "students" && currentClass && (
                          <SessionStudentsTab
                            key={activeSession.id}
                            sessionId={activeSession.id}
                            classId={currentClass.id}
                            isSessionMentor={
                              activeSession.mentorId === user?.id
                            }
                          />
                        )}
                      </div>
                    </div>
                  ) : activeSessionError ? (
                    <div className="p-6">
                      <ErrorState
                        error={normalizeApiError(activeSessionError)}
                        onRetry={() => void refetchActiveSession()}
                      />
                    </div>
                  ) : loadingActiveSession ? (
                    <div className="p-6">
                      <SkeletonState />
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center p-8">
                      <div className="max-w-md w-full text-center space-y-2">
                        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 border border-brand-200 text-brand-700">
                          <Calendar className="h-5 w-5" />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-ink">
                          {mentorText("selectASessionSlot")}{" "}
                        </h3>
                        <p className="text-[11px] text-ink-3 max-w-xs mx-auto">
                          {mentorText(
                            "chooseASessionSlotFromTheListOnTheLeftToView",
                          )}{" "}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {selectedClassId ? (
        <PhinPageContextBridge
          syncKey={`mentor-class:${selectedClassId}:${currentClass?.name ?? ""}:${activeView}`}
          data={{
            key: "mentor-class",
            classId: selectedClassId,
            classNameLabel: currentClass?.name,
            hideChatEntry: activeView === "messages",
            avoidBottomRightComposer: activeView === "messages",
          }}
        />
      ) : null}
    </div>
  );
}
