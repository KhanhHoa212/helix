import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  ChevronRight,
  Home,
  Pencil,
  Settings2,
  Users,
} from "lucide-react";
import { Button, StatusBadge, Toast } from "@/components/ui";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import ClassOverviewTab from "@/features/coordinator/components/ClassOverviewTab";
import ClassSetupTab from "@/features/coordinator/components/ClassSetupTab";
import ClassSessionsTab from "@/features/coordinator/components/ClassSessionsTab";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import type { FeedbackMessage } from "@/shared/types/api";
import { formatDate } from "@/shared/utils/date";
import { Link } from "react-router-dom";

type WorkspaceTab = "overview" | "setup" | "sessions";

const TABS: { key: WorkspaceTab; label: string; icon: React.ElementType }[] = [
  { key: "overview", label: "Overview", icon: Home },
  { key: "setup", label: "Setup", icon: Settings2 },
  { key: "sessions", label: "Sessions", icon: CalendarClock },
];

interface ClassWorkspacePaneProps {
  classId: number;
  initialTab?: WorkspaceTab;
  onMutated?: () => void;
}

export default function ClassWorkspacePane({
  classId,
  initialTab = "overview",
  onMutated,
}: ClassWorkspacePaneProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const [editingClass, setEditingClass] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  // Trigger to auto-open the schedule dialog from Overview → Generate
  const [autoOpenSchedule, setAutoOpenSchedule] = useState(false);

  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
    { queryKey: coordinatorQueryKeys.classes.detail(classId) }
  );

  if (resource.loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingState label="Loading class…" />
      </div>
    );
  }
  if (resource.error) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }
  const classDetail = resource.data;
  if (!classDetail) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <ErrorState error={{ message: "Class not found." }} />
      </div>
    );
  }

  const archived = classDetail.status === "Archived";

  const handleFeedback = (msg: FeedbackMessage) => {
    setFeedback(msg);
    onMutated?.();
  };

  // Navigate to Setup tab; optionally open schedule dialog immediately
  const goToSetup = (openSchedule = false) => {
    setAutoOpenSchedule(openSchedule);
    setActiveTab("setup");
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* ─── Sticky header ─── */}
      <div className="shrink-0 border-b border-line bg-white">
        <div className="px-6 pt-4 pb-3">
          {/* Breadcrumbs */}
          <nav
            className="mb-2 flex items-center gap-1 text-[11px] text-ink-muted"
            aria-label="Breadcrumb"
          >
            <Link
              to={coordinatorRoutes.programs}
              className="hover:text-brand-600"
            >
              Programs
            </Link>
            <ChevronRight size={10} />
            <Link
              to={coordinatorRoutes.program(classDetail.programId)}
              className="max-w-[100px] truncate hover:text-brand-600"
            >
              {classDetail.programName}
            </Link>
            <ChevronRight size={10} />
            <Link
              to={coordinatorRoutes.course(classDetail.courseId)}
              className="max-w-[100px] truncate hover:text-brand-600"
            >
              {classDetail.courseName}
            </Link>
            <ChevronRight size={10} />
            <span className="max-w-[100px] truncate font-medium text-ink-dark">
              {classDetail.name}
            </span>
          </nav>

          {/* Title row */}
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
                <Users size={20} strokeWidth={1.5} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-[20px] font-extrabold leading-none text-brand-950">
                    {classDetail.name}
                  </h1>
                  <StatusBadge status={classDetail.status} />
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">
                  {classDetail.courseName} · {classDetail.programName}
                </div>
              </div>
            </div>

            {/* Single primary action: Edit class */}
            {!archived && (
              <Button
                variant="secondary"
                icon={Pencil}
                onClick={() => setEditingClass(true)}
              >
                Edit class
              </Button>
            )}
          </div>

          {/* Quick stats row */}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] text-ink-muted">
            <div className="flex items-center gap-1.5">
              <Users size={13} className="text-brand-500" />
              <span>
                <strong className="text-ink-dark">
                  {classDetail.activeEnrollmentsCount}/{classDetail.capacity}
                </strong>{" "}
                enrolled
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarClock size={13} className="text-brand-500" />
              <span>
                <strong className="text-ink-dark">
                  {classDetail.sessionsCount}
                </strong>{" "}
                sessions
              </span>
            </div>
            {classDetail.startDate ? (
              <span className="text-ink-subtle">
                {formatDate(classDetail.startDate, "DD MMM YYYY")}
                {classDetail.endDate
                  ? ` – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : ""}
              </span>
            ) : (
              <span className="italic text-ink-subtle">Delivery period not set</span>
            )}
            {classDetail.mentor && (
              <span className="flex items-center gap-1">
                <span className="text-ink-subtle">Mentor:</span>
                <strong className="text-ink-dark">
                  {classDetail.mentor.fullName}
                </strong>
              </span>
            )}
          </div>
        </div>

        {/* Workspace tabs */}
        <nav className="flex gap-0 px-6" aria-label="Class workspace">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setAutoOpenSchedule(false);
                  setActiveTab(tab.key);
                }}
                className={cn(
                  "relative flex items-center gap-2 px-4 py-3 text-[13px] font-semibold transition-colors",
                  "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5",
                  isActive
                    ? "text-brand-700 after:bg-brand-600"
                    : "text-ink-muted hover:text-ink-dark after:bg-transparent"
                )}
              >
                <Icon size={14} strokeWidth={1.5} />
                {tab.label}
                {tab.key === "sessions" && classDetail.sessionsCount > 0 && (
                  <span className="rounded-full bg-brand-100 px-1.5 py-0.5 text-[10px] font-bold text-brand-700">
                    {classDetail.sessionsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* ─── Tab content area ─── */}
      <div className="flex-1 overflow-y-auto bg-[#f5f7fa]">
        {activeTab === "overview" && (
          <ClassOverviewTab
            classDetail={classDetail}
            onAssignMentor={() => goToSetup()}
            onConfigureSchedule={() => goToSetup()}
            onGenerateSessions={() => goToSetup(true)}
            onEditClass={() => setEditingClass(true)}
            onSwitchToSetup={() => goToSetup()}
            onSwitchToSessions={() => setActiveTab("sessions")}
          />
        )}
        {activeTab === "setup" && (
          <ClassSetupTab
            key={`setup-${classDetail.updatedAt}`}
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onSessionsGenerated={() => {
              void queryClient.invalidateQueries({
                queryKey: coordinatorQueryKeys.classes.detail(classId),
              });
            }}
            onEditClass={() => setEditingClass(true)}
            autoOpenSchedule={autoOpenSchedule}
          />
        )}
        {activeTab === "sessions" && (
          <ClassSessionsTab
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onGoToSetup={() => goToSetup()}
            onGenerateSessions={() => goToSetup(true)}
          />
        )}
      </div>

      {/* ─── Dialogs ─── */}
      <ClassEditorDialog
        open={editingClass}
        classItem={classDetail}
        courseId={classDetail.courseId}
        courseName={classDetail.courseName}
        onClose={() => setEditingClass(false)}
        onSaved={() => handleFeedback({ tone: "success", text: "Class updated." })}
      />

      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      )}
    </div>
  );
}
