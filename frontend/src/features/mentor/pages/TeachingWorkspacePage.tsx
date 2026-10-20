import { useState, useMemo, useRef, useEffect, useLayoutEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Video,
  ExternalLink,
  BookOpen,
  RotateCcw,
  Folder,
  ChevronLeft,
  ChevronDown,
  Check,
  Users,
  Search,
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
import { SessionOverviewTab } from "../components/SessionOverviewTab";
import { SessionMaterialsTab } from "../components/SessionMaterialsTab";
import { SessionExercisesTab } from "../components/SessionExercisesTab";
import { SessionStudentsTab } from "../components/SessionStudentsTab";
import { StatusBadge, Button } from "@/components/ui";
import {
  SkeletonState,
  EmptyState,
  ErrorState,
} from "@/components/common/AsyncStates";
import { normalizeApiError } from "@/shared/api/apiError";
import { cn } from "@/shared/utils/cn";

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

export default function TeachingWorkspacePage() {
  const queryClient = useQueryClient();
  const { classId: paramClassId, sessionId: paramSessionId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  // URL State
  const viewParam = searchParams.get("view");
  const activeTabParam = searchParams.get("tab");

  const activeView: WorkspaceViewMode =
    viewParam === "assignments" || viewParam === "materials"
      ? viewParam
      : "session";
  const sessionActiveTab: SessionTab =
    activeTabParam === "overview" ||
    activeTabParam === "materials" ||
    activeTabParam === "students"
      ? activeTabParam
      : "exercises";

  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    SessionStatus | ""
  >("");
  const [sessionPage, setSessionPage] = useState(1);
  const [classPage, setClassPage] = useState(1);
  const [isSlotsOpen, setIsSlotsOpen] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches,
  );

  // Class Switcher Dropdown State
  const [classSwitcherOpen, setClassSwitcherOpen] = useState(false);
  const [classSearch, setClassSearch] = useState("");
  const classSwitcherRef = useRef<HTMLDivElement>(null);
  const subTabContentRef = useRef<HTMLDivElement>(null);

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

  const handleToggleSlots = (open?: boolean) => {
    setIsSlotsOpen((prev) => (open !== undefined ? open : !prev));
  };

  // 1. Fetch Mentor Classes
  const {
    data: classesPage,
    isLoading: loadingClasses,
    isError: isClassesError,
    error: classesError,
    refetch: refetchClasses,
  } = useQuery({
    queryKey: ["mentor-classes", user?.id],
    queryFn: () =>
      classesApi.list({
        mentorId: user?.id,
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
          mentorId: user?.id,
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
    queryKey: ["class-direct", paramClassId],
    queryFn: () => classesApi.get(Number(paramClassId)),
    enabled:
      !!paramClassId &&
      !loadingClasses &&
      !classes.some((c) => c.id === Number(paramClassId)),
  });
  const directClass = directClassResource.data;

  const currentClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || directClass || null,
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
    data: sessionsData,
    isLoading: loadingSessions,
    isError: isSessionsError,
    error: sessionsError,
    refetch: refetchSessions,
  } = useQuery({
    queryKey: [
      "class-sessions",
      selectedClassId,
      sessionStatusFilter,
      sessionPage,
    ],
    queryFn: () =>
      sessionsApi.list({
        classId: selectedClassId!,
        status: sessionStatusFilter,
        pageNumber: sessionPage,
        pageSize: 10,
      }),
    enabled: !!selectedClassId,
  });

  const sessions = useMemo(() => sessionsData?.items || [], [sessionsData]);
  const selectedSessionId = paramSessionId
    ? Number(paramSessionId)
    : (sessions[0]?.id ?? null);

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
  });

  useLayoutEffect(() => {
    if (subTabContentRef.current) {
      subTabContentRef.current.scrollTop = 0;
      subTabContentRef.current.scrollLeft = 0;
    }
  }, [sessionActiveTab, activeSession?.id]);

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

  // Refresh all workspace queries
  const handleRefreshAll = () => {
    for (const prefix of [
      "class-assignments",
      "class-materials",
      "assignments",
      "session-materials",
    ]) {
      void queryClient.invalidateQueries({ queryKey: [prefix] });
    }
    void refetchClasses();
    void refetchSessions();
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
    setClassSwitcherOpen(false);
    setIsSlotsOpen(window.matchMedia("(min-width: 1024px)").matches);
    navigate(`/mentor/classes/${newClassId}?view=${activeView}`);
  };

  const handleSelectView = (mode: WorkspaceViewMode) => {
    if (mode === "session") {
      setIsSlotsOpen(window.matchMedia("(min-width: 1024px)").matches);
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
    if (!window.matchMedia("(min-width: 1024px)").matches)
      setIsSlotsOpen(false);
    navigate(
      `/mentor/classes/${selectedClassId}/sessions/${sessionId}?view=session&tab=${sessionActiveTab}`,
    );
  };

  const handleSetSessionTab = (tab: SessionTab) => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", tab);
    nextParams.set("view", "session");
    setSearchParams(nextParams, {
      replace: true,
      preventScrollReset: true,
    });
  };

  if (isClassesError) {
    return (
      <div className="p-8 max-w-lg mx-auto">
        <ErrorState
          error={normalizeApiError(
            classesError,
            "Unable to load assigned classes.",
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
          Back to My Classes
        </Button>
        {directClassResource.isLoading ? (
          <SkeletonState />
        ) : (
          <ErrorState
            error={normalizeApiError(
              directClassResource.error,
              "Unable to load this class.",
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
          title="No classes assigned"
          description="You are currently not assigned as a Mentor to any classes. Please contact your Coordinator for assistance."
        />
      </div>
    );
  }

  // Determine current active slot index
  const activeSessionIndex = sessions.findIndex(
    (s) => s.id === activeSession?.id,
  );
  const activeSlotIndex =
    activeSessionIndex >= 0
      ? (sessionPage - 1) * 10 + activeSessionIndex + 1
      : null;

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-canvas">
      {/* ========================================================= */}
      {/* 1. SEAMLESS TOP TOOLBAR (Flush under Header, Full Width)  */}
      {/* ========================================================= */}
      <header className="px-4 sm:px-6 py-2.5 border-b border-line bg-white shrink-0 z-20">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
          {/* Left: Back & Class Switcher */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/mentor/classes")}
              className="inline-flex min-h-8 min-w-8 items-center justify-center gap-0.5 text-xs font-semibold text-ink-muted hover:text-ink transition-colors shrink-0 group cursor-pointer"
              aria-label="Back to My Classes"
              title="Back to My Classes"
            >
              <ChevronLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
              <span className="hidden sm:inline">Classes</span>
            </button>

            <span className="text-line-dark text-xs hidden sm:inline">/</span>

            {/* Smart Class Switcher Dropdown */}
            <div className="relative" ref={classSwitcherRef}>
              <button
                type="button"
                onClick={() => setClassSwitcherOpen(!classSwitcherOpen)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-line bg-surface-2 hover:bg-white hover:border-brand-400 hover:shadow-2xs transition-all text-left cursor-pointer"
                aria-expanded={classSwitcherOpen}
                aria-haspopup="true"
              >
                <span
                  className={cn(
                    "w-2 h-2 rounded-full shrink-0",
                    currentClass?.status === "InProgress"
                      ? "bg-emerald-500 ring-2 ring-emerald-100"
                      : currentClass?.status === "Upcoming"
                        ? "bg-amber-500"
                        : "bg-slate-400",
                  )}
                />
                <span className="text-xs font-bold text-ink truncate max-w-[130px] sm:max-w-[180px]">
                  {currentClass?.name || "Select Class"}
                </span>
                {currentClass?.courseName && (
                  <span className="text-[11px] text-ink-3 hidden md:inline truncate max-w-[140px]">
                    • {currentClass.courseName}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    "w-3 h-3 text-ink-3 transition-transform ml-0.5",
                    classSwitcherOpen && "rotate-180 text-brand-700",
                  )}
                />
              </button>

              {/* Class Switcher Popover */}
              {classSwitcherOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-72 sm:w-80 rounded-xl border border-line/90 bg-white p-2 shadow-xl ring-1 ring-slate-900/5 z-50 animate-in fade-in zoom-in-95 duration-150">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-3 flex items-center justify-between">
                    <span>
                      Assigned Classes (
                      {switcher.data?.totalCount ??
                        classesPage?.totalCount ??
                        0}
                      )
                    </span>
                    <span className="text-[10px] text-brand-700 font-semibold">
                      Switch
                    </span>
                  </div>

                  {(classSearch || (classesPage?.totalCount ?? 0) > 4) && (
                    <div className="px-1 pb-1.5">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-ink-3" />
                        <input
                          type="text"
                          placeholder="Filter classes..."
                          value={classSearch}
                          onChange={(e) => {
                            setClassSearch(e.target.value);
                            setClassPage(1);
                          }}
                          aria-label="Search assigned classes"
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
                          No matching classes.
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
                            "w-full flex items-center justify-between gap-2 p-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer",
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
                              <div className="font-bold text-ink leading-tight truncate">
                                {c.name}
                              </div>
                              <div className="text-[10px] text-ink-3 truncate leading-tight mt-0.5">
                                {c.courseName}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="text-[9px] font-medium text-ink-3 bg-surface-2 px-1.5 py-0.2 rounded border border-line/60">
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
                      aria-label="Class pages"
                      className="flex items-center justify-between gap-2 border-t border-line pt-2 text-xs"
                    >
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={switcher.isFetching || classPage <= 1}
                        onClick={() => setClassPage((page) => page - 1)}
                      >
                        Previous classes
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
                        Next classes
                      </Button>
                    </nav>
                  )}
                </div>
              )}
            </div>

            {/* Status & Enrollment */}
            {currentClass?.status && (
              <StatusBadge status={currentClass.status} variant="dot" />
            )}

            {currentClass?.activeEnrollmentsCount !== undefined && (
              <span className="hidden xl:inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-ink-2 border border-line/70 shrink-0">
                <Users className="w-3 h-3 text-ink-3" />
                <span>
                  {currentClass.activeEnrollmentsCount}/
                  {currentClass.capacity || 30}
                </span>
              </span>
            )}
          </div>

          {/* Right: Integrated View Tabs & Actions */}
          <div className="flex min-w-0 max-w-full items-center gap-2.5 self-end sm:self-auto">
            <nav className="inline-flex min-w-0 overflow-x-auto items-center p-0.5 rounded-lg bg-surface-2 border border-line/80 shadow-2xs">
              <button
                type="button"
                onClick={() => handleSelectView("session")}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-transparent px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer",
                  activeView === "session"
                    ? "bg-white text-brand-800 shadow-2xs border border-line/60"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Slots</span>
                <span
                  className={cn(
                    "text-[9px] font-extrabold px-1.5 py-0.2 rounded-full",
                    activeView === "session"
                      ? "bg-brand-50 text-brand-800"
                      : "bg-line/60 text-ink-3",
                  )}
                >
                  {sessionsData?.totalCount ?? sessions.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectView("materials")}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-transparent px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer",
                  activeView === "materials"
                    ? "bg-white text-brand-800 shadow-2xs border border-line/60"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Materials</span>
                <span
                  className={cn(
                    "text-[9px] font-extrabold px-1.5 py-0.2 rounded-full",
                    activeView === "materials"
                      ? "bg-brand-50 text-brand-800"
                      : "bg-line/60 text-ink-3",
                  )}
                >
                  {materialSummary?.totalCount ?? 0}
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectView("assignments")}
                className={cn(
                  "inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-transparent px-2.5 py-1 rounded-md text-xs font-bold transition-all cursor-pointer",
                  activeView === "assignments"
                    ? "bg-white text-brand-800 shadow-2xs border border-line/60"
                    : "text-ink-2 hover:text-ink",
                )}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Assignments</span>
                <span
                  className={cn(
                    "text-[9px] font-extrabold px-1.5 py-0.2 rounded-full",
                    assignmentSummary?.counts?.pending
                      ? "bg-amber-100 text-amber-800 font-black"
                      : activeView === "assignments"
                        ? "bg-brand-50 text-brand-800"
                        : "bg-line/60 text-ink-3",
                  )}
                >
                  {assignmentSummary?.totalCount ?? 0}
                </span>
              </button>
            </nav>

            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex h-8 min-w-8 items-center justify-center gap-1 px-2 rounded-lg border border-line/80 bg-white text-xs font-semibold text-ink-2 hover:bg-slate-50 hover:text-ink transition-colors shadow-2xs cursor-pointer"
              title="Refresh workspace data"
            >
              <RotateCcw className="w-3 h-3 text-brand-700 shrink-0" />
              <span className="hidden md:inline text-[11px]">Sync</span>
            </button>
          </div>
        </div>
      </header>

      {/* ========================================================= */}
      {/* 2. FULL-BLEED SEAMLESS WORKSPACE CONTAINER                */}
      {/* ========================================================= */}
      <main className="flex-1 min-h-0 flex flex-col overflow-hidden w-full bg-canvas">
        {/* VIEW 1: Full-Width Class Materials */}
        {activeView === "materials" && currentClass && (
          <div
            key={currentClass.id}
            className="flex-1 overflow-y-auto p-4 sm:p-6 min-h-0 bg-canvas"
          >
            <ClassMaterialsView
              key={currentClass.id}
              currentClass={currentClass}
              isMentor={true}
            />
          </div>
        )}

        {/* VIEW 2: Full-Width Class Assignments */}
        {activeView === "assignments" && currentClass && (
          <div
            key={currentClass.id}
            className="flex-1 overflow-y-auto p-4 sm:p-6 min-h-0 bg-canvas"
          >
            <ClassAssignmentsView
              key={currentClass.id}
              currentClass={currentClass}
            />
          </div>
        )}

        {/* VIEW 3: Schedule & Sessions */}
        {activeView === "session" && (
          <>
            {!isSlotsOpen && (sessions.length > 0 || sessionStatusFilter) && (
              <div className="border-b border-line bg-white px-4 py-2">
                <Button
                  variant="secondary"
                  size="sm"
                  aria-expanded={isSlotsOpen}
                  aria-controls="session-slots"
                  onClick={() => setIsSlotsOpen(true)}
                >
                  Show session slots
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
            ) : sessions.length === 0 && !sessionStatusFilter ? (
              <div className="flex-1 flex items-center justify-center p-6 min-h-0">
                <div className="max-w-md w-full text-center space-y-4">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 border border-brand-200 text-brand-700 shadow-2xs">
                    <Calendar className="h-6 w-6" />
                  </div>

                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-bold text-ink">
                      No session slots scheduled yet for{" "}
                      {currentClass?.name || "this class"}
                    </h2>
                    <p className="text-xs text-ink-2 leading-relaxed">
                      The coordinator is currently organizing the session
                      timetable. You can prepare teaching materials or create
                      assignments in advance.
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
                          Manage →
                        </span>
                      </div>
                      <div className="font-bold text-xs text-ink group-hover:text-brand-900">
                        Class Materials ({materialSummary?.totalCount ?? 0})
                      </div>
                      <div className="text-[10px] text-ink-3 mt-0.5 leading-normal">
                        Upload syllabi, slides, and files.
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
                          Manage →
                        </span>
                      </div>
                      <div className="font-bold text-xs text-ink group-hover:text-accent-700">
                        Assignments ({assignmentSummary?.totalCount ?? 0})
                      </div>
                      <div className="text-[10px] text-ink-3 mt-0.5 leading-normal">
                        Create homework and quizzes.
                      </div>
                    </button>
                  </div>

                  <div className="text-[10px] text-ink-3 pt-2 border-t border-line/60">
                    💡 Session slots and attendance rosters will appear here
                    once scheduled.
                  </div>
                </div>
              </div>
            ) : (
              /* Case 3B: Sessions Exist -> Integrated 2-Column Master-Detail Inside ONE Card */
              <div className="flex-1 flex flex-row min-h-0 overflow-hidden w-full h-full relative">
                {isSlotsOpen && (
                  <button
                    type="button"
                    aria-label="Close session slots"
                    className="absolute inset-0 z-20 bg-black/20 lg:hidden"
                    onClick={() => setIsSlotsOpen(false)}
                  />
                )}
                {/* Left Column: Integrated Session Slots */}
                <ClassMasterPanel
                  sessionsData={sessionsData}
                  loadingSessions={loadingSessions}
                  isSessionsError={isSessionsError}
                  onRetrySessions={() => void refetchSessions()}
                  selectedSessionId={selectedSessionId}
                  onSelectSession={handleSelectSession}
                  sessionStatusFilter={sessionStatusFilter}
                  onStatusFilterChange={setSessionStatusFilter}
                  sessionPage={sessionPage}
                  onSessionPageChange={setSessionPage}
                  isSlotsOpen={isSlotsOpen}
                  onToggleSlots={handleToggleSlots}
                />

                {/* Right Column: Integrated Session Detail Area */}
                <div className="flex-1 min-w-0 flex flex-col bg-canvas overflow-hidden h-full">
                  {sessions.length === 0 && sessionStatusFilter ? (
                    <div className="p-6">
                      <EmptyState
                        title="No sessions match this status"
                        description="Choose another status to see the class schedule."
                      />
                      <Button
                        variant="secondary"
                        onClick={() => setSessionStatusFilter("")}
                      >
                        Clear status filter
                      </Button>
                    </div>
                  ) : activeSession &&
                    activeSession.classId !== selectedClassId ? (
                    <div className="p-6">
                      <ErrorState
                        error={{
                          message:
                            "This session does not belong to the selected class. Choose a session from the class schedule.",
                        }}
                      />
                    </div>
                  ) : activeSession ? (
                    <div className="flex-1 flex flex-col min-h-0 h-full overflow-hidden">
                      {/* Session Top Bar */}
                      <div className="border-b border-line/70 px-4 py-2.5 bg-white shrink-0">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-brand-700 bg-brand-50 px-2 py-0.5 rounded border border-brand-200/70">
                                {activeSlotIndex
                                  ? `Slot #${activeSlotIndex}`
                                  : "Session Slot"}
                              </span>
                              <span className="text-slate-300">•</span>
                              <StatusBadge status={activeSession.status} />
                            </div>
                            <h2 className="text-sm sm:text-base font-bold text-ink truncate">
                              {activeSession.title ||
                                `Slot on ${formatSlotDate(activeSession.sessionDate)}`}
                            </h2>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-ink-3">
                              <span className="flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                <span>
                                  {formatSlotDate(activeSession.sessionDate)}
                                </span>
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5 text-slate-400" />
                                <span>
                                  {formatSlotTime(
                                    activeSession.startTime,
                                    activeSession.endTime,
                                  )}
                                </span>
                              </span>
                            </div>
                          </div>

                          {/* Room Links & Actions */}
                          <div className="flex items-center gap-1.5 shrink-0">
                            {activeSession.meetingLink && (
                              <a
                                href={activeSession.meetingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-700 px-3 text-xs font-semibold text-white shadow-2xs hover:bg-brand-800 transition-colors"
                              >
                                <Video className="h-3.5 w-3.5" />
                                <span>Join Classroom</span>
                                <ExternalLink className="h-3 w-3 ml-0.5 opacity-70" />
                              </a>
                            )}
                            {activeSession.recordingLink && (
                              <a
                                href={activeSession.recordingLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line bg-white px-2.5 text-xs font-semibold text-ink hover:bg-slate-50 transition-colors"
                              >
                                <span>Recording</span>
                                <ExternalLink className="h-3 w-3 ml-0.5 opacity-70" />
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Session Sub-Tabs Bar */}
                        <div className="mt-2.5 flex min-w-0 items-center gap-3 overflow-x-auto border-b border-line -mb-2.5 pt-0.5 bg-white text-xs font-semibold sm:gap-6 [&>button]:shrink-0 [&>button]:whitespace-nowrap [&>button]:min-h-8">
                          <button
                            type="button"
                            onClick={() => handleSetSessionTab("students")}
                            className={cn(
                              "pb-2.5 border-b-2 transition-colors cursor-pointer text-xs",
                              sessionActiveTab === "students"
                                ? "border-brand-700 text-brand-700 font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800",
                            )}
                          >
                            Attendance
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetSessionTab("exercises")}
                            className={cn(
                              "pb-2.5 border-b-2 transition-colors cursor-pointer text-xs",
                              sessionActiveTab === "exercises"
                                ? "border-brand-700 text-brand-700 font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800",
                            )}
                          >
                            Quizzes & Exercises
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetSessionTab("materials")}
                            className={cn(
                              "pb-2.5 border-b-2 transition-colors cursor-pointer text-xs",
                              sessionActiveTab === "materials"
                                ? "border-brand-700 text-brand-700 font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800",
                            )}
                          >
                            Materials
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSetSessionTab("overview")}
                            className={cn(
                              "pb-2.5 border-b-2 transition-colors cursor-pointer text-xs",
                              sessionActiveTab === "overview"
                                ? "border-brand-700 text-brand-700 font-bold"
                                : "border-transparent text-slate-500 hover:text-slate-800",
                            )}
                          >
                            Overview
                          </button>
                        </div>
                      </div>

                      {/* Sub-Tab Content Area */}
                      <div
                        ref={subTabContentRef}
                        className="flex-1 overflow-y-auto p-3.5 sm:p-5 bg-canvas min-h-0"
                      >
                        {sessionActiveTab === "overview" && (
                          <SessionOverviewTab
                            key={activeSession.id}
                            session={activeSession}
                            isSessionMentor={
                              activeSession.mentorId === user?.id
                            }
                            onSessionUpdated={() => {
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
                          Select a session slot
                        </h3>
                        <p className="text-[11px] text-ink-3 max-w-xs mx-auto">
                          Choose a session slot from the list on the left to
                          view attendance, quizzes, and learning materials.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
