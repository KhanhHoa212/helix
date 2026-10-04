import { useState, useMemo } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Video,
  ExternalLink,
  BookOpen,
  X,
  Menu,
  AlertCircle,
  RotateCcw,
  Folder,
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

type SessionTab = "overview" | "materials" | "exercises" | "students";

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
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // 1. Fetch Mentor Classes
  const {
    data: classesPage,
    isLoading: loadingClasses,
    isError: isClassesError,
    error: classesError,
    refetch: refetchClasses,
  } = useQuery({
    queryKey: ["mentor-classes", user?.id, classPage],
    queryFn: () =>
      classesApi.list({
        mentorId: user?.id,
        pageNumber: classPage,
        pageSize: 20,
      }),
    enabled: !!user?.id,
  });

  const classes = useMemo(() => classesPage?.items || [], [classesPage]);
  const selectedClassId = paramClassId
    ? Number(paramClassId)
    : (classes[0]?.id ?? null);

  // Fallback query if classId in URL is not among the loaded classes list (e.g. outside first 100)
  const { data: directClass } = useQuery({
    queryKey: ["class-direct", paramClassId],
    queryFn: () => classesApi.get(Number(paramClassId)),
    enabled:
      !!paramClassId &&
      !loadingClasses &&
      !classes.some((c) => c.id === Number(paramClassId)),
  });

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
        pageSize: 20,
      }),
    enabled: !!selectedClassId,
  });

  const sessions = useMemo(() => sessionsData?.items || [], [sessionsData]);
  const selectedSessionId = paramSessionId ? Number(paramSessionId) : null;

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
    setMobileDrawerOpen(false);
    navigate(`/mentor/classes/${newClassId}?view=${activeView}`);
  };

  const handleSelectView = (mode: WorkspaceViewMode) => {
    setMobileDrawerOpen(false);
    if (mode === "session") {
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
    setMobileDrawerOpen(false);
    navigate(
      `/mentor/classes/${selectedClassId}/sessions/${sessionId}?view=session&tab=${sessionActiveTab}`,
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
            "Unable to load assigned classes.",
          )}
          onRetry={() => void refetchClasses()}
        />
      </div>
    );
  }

  if (loadingClasses && !classes.length) {
    return (
      <div className="p-8">
        <SkeletonState />
      </div>
    );
  }

  if (!loadingClasses && classes.length === 0) {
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
      ? (sessionPage - 1) * 20 + activeSessionIndex + 1
      : null;

  return (
    <div className="flex flex-col h-[calc(100vh-64px)] w-full overflow-hidden bg-white">
      {/* ========================================================= */}
      {/* 1. TOP HEADER BANNER (Matching reference photo)           */}
      {/* ========================================================= */}
      <header className="px-5 py-3 border-b border-slate-200/80 bg-white shrink-0 shadow-2xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              {/* Mobile Drawer Trigger (<1024px) */}
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                className="lg:hidden p-1 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 mr-1"
                aria-label="Open Classes & Slots navigation"
              >
                <Menu className="w-4 h-4" />
              </button>

              <h1 className="text-base sm:text-lg md:text-xl font-extrabold text-slate-900 tracking-tight truncate">
                {currentClass?.courseName || currentClass?.name}
                {currentClass?.name ? ` – ${currentClass.name}` : ""}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500 font-medium">
              <span className="font-extrabold text-brand-700 bg-brand-50 px-2 py-0.5 rounded text-[11px] border border-brand-100">
                {currentClass?.programName || "Hope English"}
              </span>
              <span>•</span>
              <span>
                Class:{" "}
                <strong className="text-slate-800 font-bold">
                  {currentClass?.name}
                </strong>
              </span>
              {currentClass?.activeEnrollmentsCount !== undefined && (
                <>
                  <span>•</span>
                  <span>{currentClass.activeEnrollmentsCount} students</span>
                </>
              )}
            </div>
          </div>

          <div className="text-xs text-slate-500 font-medium md:text-right shrink-0">
            <span>
              Owner:{" "}
              <strong className="text-slate-800 font-bold">
                {user?.fullName || "Assigned Mentor"}
              </strong>
            </span>
          </div>
        </div>

        {/* Top Navigation Action Pills (Slot histories, Materials, Assignments, Refresh) */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => handleSelectView("session")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              activeView === "session"
                ? "border-purple-300 bg-purple-50 text-purple-900 shadow-2xs ring-1 ring-purple-200 font-extrabold"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300"
            }`}
          >
            <Calendar className="w-4 h-4 text-purple-600 shrink-0" />
            <span>Slot histories</span>
            <span className="bg-purple-100 text-purple-800 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
              {sessionsData?.totalCount ?? sessions.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectView("materials")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              activeView === "materials"
                ? "border-blue-300 bg-blue-50 text-blue-900 shadow-2xs ring-1 ring-blue-200 font-extrabold"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300"
            }`}
          >
            <Folder className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Materials</span>
            <span className="bg-blue-100 text-blue-800 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
              {materialSummary?.totalCount ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectView("assignments")}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
              activeView === "assignments"
                ? "border-amber-300 bg-amber-50 text-amber-900 shadow-2xs ring-1 ring-amber-200 font-extrabold"
                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-300"
            }`}
          >
            <BookOpen className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Assignments</span>
            {assignmentSummary?.counts?.pending ? (
              <span className="bg-amber-600 text-white text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
                {assignmentSummary.counts.pending}
              </span>
            ) : (
              <span className="bg-amber-100 text-amber-800 text-[10px] font-extrabold px-1.5 py-0.2 rounded-full">
                {assignmentSummary?.totalCount ?? 0}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={handleRefreshAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 transition-all shadow-2xs ml-auto"
            title="Refresh current data"
          >
            <RotateCcw className="w-3.5 h-3.5 text-sky-600 shrink-0" />
            <span>Refresh</span>
          </button>
        </div>
      </header>

      {/* ========================================================= */}
      {/* 2. MAIN WORKSPACE: 2 Slim Sidebars + Fluid Content Canvas */}
      {/* ========================================================= */}
      <div className="flex-1 flex overflow-hidden w-full">
        {/* Left Sidebars (Desktop >= 1024px) */}
        <div className="hidden lg:flex h-full shrink-0">
          <ClassMasterPanel
            classPage={classPage}
            classTotalPages={classesPage?.totalPages ?? 1}
            classCount={classesPage?.totalCount ?? 0}
            onClassPageChange={setClassPage}
            classes={classes}
            currentClass={currentClass}
            onSelectClass={handleSelectClass}
            activeView={activeView}
            onSelectView={handleSelectView}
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
            assignmentCount={assignmentSummary?.totalCount ?? 0}
            needsGradingCount={assignmentSummary?.counts?.pending ?? 0}
            materialCount={materialSummary?.totalCount ?? 0}
          />
        </div>

        {/* Mobile Drawer (< 1024px) */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden animate-in fade-in duration-200">
            <div
              className="fixed inset-0 bg-black/40 backdrop-blur-xs"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <div className="relative flex w-auto max-w-sm flex-1 flex-col bg-white shadow-2xl animate-in slide-in-from-left duration-200">
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2.5 bg-slate-50">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Classes & Slots
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation"
                  className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 transition-colors"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">
                <ClassMasterPanel
                  classPage={classPage}
                  classTotalPages={classesPage?.totalPages ?? 1}
                  classCount={classesPage?.totalCount ?? 0}
                  onClassPageChange={setClassPage}
                  classes={classes}
                  currentClass={currentClass}
                  onSelectClass={handleSelectClass}
                  activeView={activeView}
                  onSelectView={handleSelectView}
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
                  assignmentCount={assignmentSummary?.totalCount ?? 0}
                  needsGradingCount={assignmentSummary?.counts?.pending ?? 0}
                  materialCount={materialSummary?.totalCount ?? 0}
                />
              </div>
            </div>
          </div>
        )}

        {/* Right Detail Content Canvas (Full Width) */}
        <main className="flex-1 flex flex-col h-full min-w-0 bg-slate-50/60 overflow-hidden">
          {/* Content based on Active View */}
          {activeView === "assignments" && currentClass ? (
            <ClassAssignmentsView
              key={currentClass.id}
              currentClass={currentClass}
            />
          ) : activeView === "materials" && currentClass ? (
            <ClassMaterialsView
              key={currentClass.id}
              currentClass={currentClass}
              isMentor={true}
            />
          ) : activeView === "session" ? (
            activeSession &&
            currentClass &&
            activeSession.classId !== currentClass.id ? (
              <div className="flex-1 p-8 flex items-center justify-center">
                <div className="max-w-md w-full text-center space-y-4 p-8 rounded-2xl border border-amber-200 bg-amber-50/50">
                  <div className="w-12 h-12 rounded-full bg-amber-100 text-amber-700 mx-auto flex items-center justify-center">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Session - Class Mismatch
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      This session belongs to another class and cannot be opened
                      under {currentClass.name}.
                    </p>
                  </div>
                  <div className="flex justify-center gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() =>
                        navigate(
                          `/mentor/classes/${currentClass.id}?view=session`,
                        )
                      }
                    >
                      View {currentClass.name} Sessions
                    </Button>
                  </div>
                </div>
              </div>
            ) : activeSession ? (
              <div className="flex-1 flex flex-col h-full overflow-hidden bg-white">
                {/* Session Header (Matching Image 1 Slot Header) */}
                <div className="border-b border-slate-200 px-6 py-4 bg-white shrink-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-orange-600 bg-orange-50 px-2 py-0.5 rounded border border-orange-200">
                          {activeSlotIndex
                            ? `Slot #${activeSlotIndex}`
                            : "Session"}
                        </span>
                        <span className="text-slate-300">•</span>
                        <StatusBadge status={activeSession.status} />
                      </div>
                      <h2 className="text-base sm:text-lg font-black text-slate-900">
                        {activeSession.title ||
                          `Slot on ${activeSession.sessionDate}`}
                      </h2>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-slate-400" />
                          {activeSession.sessionDate}
                        </span>
                        <span className="flex items-center gap-1.5">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          {activeSession.startTime} - {activeSession.endTime}
                        </span>
                      </div>
                    </div>

                    {/* Room & Actions */}
                    <div className="flex items-center gap-2">
                      {activeSession.meetingLink && (
                        <a
                          href={activeSession.meetingLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-brand-700 transition-colors"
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
                          className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                          <span>Recording</span>
                          <ExternalLink className="h-3 w-3 ml-0.5 opacity-70" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Sub-tabs bar matching Image 1: GROUP | DISCUSS | GRADE | TEACHER'S MESSAGE */}
                  <div className="mt-4 flex items-center gap-6 border-b border-slate-200 -mb-4 pt-1 bg-white text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => handleSetSessionTab("overview")}
                      className={`pb-3 border-b-2 transition-all uppercase tracking-wider ${
                        sessionActiveTab === "overview"
                          ? "border-brand-600 text-brand-700 font-extrabold"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetSessionTab("exercises")}
                      className={`pb-3 border-b-2 transition-all uppercase tracking-wider ${
                        sessionActiveTab === "exercises"
                          ? "border-brand-600 text-brand-700 font-extrabold"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Session Quizzes
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetSessionTab("materials")}
                      className={`pb-3 border-b-2 transition-all uppercase tracking-wider ${
                        sessionActiveTab === "materials"
                          ? "border-brand-600 text-brand-700 font-extrabold"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Materials
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetSessionTab("students")}
                      className={`pb-3 border-b-2 transition-all uppercase tracking-wider ${
                        sessionActiveTab === "students"
                          ? "border-brand-600 text-brand-700 font-extrabold"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      Attendance
                    </button>
                  </div>
                </div>

                {/* Sub-tab content */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
                  {sessionActiveTab === "overview" && (
                    <SessionOverviewTab
                      key={activeSession.id}
                      session={activeSession}
                      isSessionMentor={activeSession.mentorId === user?.id}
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
                      isSessionMentor={activeSession.mentorId === user?.id}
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
                      isSessionMentor={activeSession.mentorId === user?.id}
                    />
                  )}
                </div>
              </div>
            ) : activeSessionError ? (
              <div className="p-8">
                <ErrorState
                  error={normalizeApiError(activeSessionError)}
                  onRetry={() => void refetchActiveSession()}
                />
              </div>
            ) : loadingActiveSession ? (
              <div className="p-8">
                <SkeletonState />
              </div>
            ) : (
              <div className="p-12 text-center my-auto">
                <Calendar className="h-10 w-10 text-slate-300 mx-auto mb-2" />
                <div className="text-base font-bold text-slate-800">
                  Select a slot
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Choose a session slot from the left navigation panel to view
                  details.
                </p>
              </div>
            )
          ) : null}
        </main>
      </div>
    </div>
  );
}
