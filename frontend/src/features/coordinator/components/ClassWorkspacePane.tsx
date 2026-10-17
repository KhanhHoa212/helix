import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarClock,
  CalendarDays,
  ChevronRight,
  Copy,
  Home,
  Pencil,
  Settings2,
  Trash2,
  UserRound,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { Button, StatusBadge, Toast } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import DuplicateClassDialog from "@/features/coordinator/components/DuplicateClassDialog";
import { WorkspaceBackLink } from "@/features/coordinator/components/AcademicNavigation";
import ClassOverviewTab from "@/features/coordinator/components/ClassOverviewTab";
import ClassSetupTab from "@/features/coordinator/components/ClassSetupTab";
import ClassSessionsTab from "@/features/coordinator/components/ClassSessionsTab";
import ClassStudentsTab from "@/features/coordinator/components/ClassStudentsTab";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { coordinatorRoutes } from "@/features/coordinator/routes";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import type { FeedbackMessage } from "@/shared/types/api";
import { formatDate } from "@/shared/utils/date";
import { Link, useLocation, useNavigate } from "react-router-dom";

type WorkspaceTab = "overview" | "setup" | "sessions" | "students";

const TABS: { key: WorkspaceTab; label: string; icon: React.ElementType }[] = [
  { key: "overview", label: "Overview", icon: Home },
  { key: "setup", label: "Setup", icon: Settings2 },
  { key: "sessions", label: "Sessions", icon: CalendarClock },
  { key: "students", label: "Students", icon: Users },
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
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const activeTab = initialTab;
  const [editingClass, setEditingClass] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [duplicatingClass, setDuplicatingClass] = useState(false);
  const [removalAction, setRemovalAction] = useState<
    "archive" | "delete" | null
  >(null);
  const [removalBusy, setRemovalBusy] = useState(false);
  const [removalError, setRemovalError] = useState<string | null>(null);

  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
    { queryKey: coordinatorQueryKeys.classes.detail(classId) },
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

  const archived =
    classDetail.status === "Archived" ||
    classDetail.courseStatus === "Archived" ||
    classDetail.programStatus === "Completed" ||
    classDetail.programStatus === "Archived";

  const handleFeedback = (msg: FeedbackMessage) => {
    setFeedback(msg);
    onMutated?.();
  };

  // URL is the single source of truth for tabs and targeted Setup actions.
  const openTab = (tab: WorkspaceTab, section = "") => {
    const path =
      tab === "setup"
        ? coordinatorRoutes.classSetup(classId)
        : tab === "sessions"
          ? coordinatorRoutes.classSessions(classId)
          : tab === "students"
            ? coordinatorRoutes.classStudents(classId)
            : coordinatorRoutes.class(classId);
    navigate(`${path}${location.search}${section ? `#${section}` : ""}`, {
      state: location.state,
    });
  };
  const goToSetup = (section = "") => openTab("setup", section);

  const removeClass = async () => {
    if (!removalAction) return;

    setRemovalBusy(true);
    setRemovalError(null);
    try {
      if (removalAction === "delete") {
        await classesApi.delete(classDetail.id);
      } else {
        await classesApi.archive(classDetail.id);
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.classes.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.courses.all,
        }),
        queryClient.invalidateQueries({
          queryKey: coordinatorQueryKeys.programs.all,
        }),
      ]);
      onMutated?.();
      toast.success(
        removalAction === "delete"
          ? `Class "${classDetail.name}" was permanently deleted.`
          : `Class "${classDetail.name}" was archived.`,
      );
      navigate(`${coordinatorRoutes.classes}${location.search}`, {
        state: location.state,
      });
    } catch (error) {
      setRemovalError(normalizeApiError(error).message);
      setRemovalBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* ─── Sticky header ─── */}
      <div className="shrink-0 border-b border-line bg-white pt-4">
        <div className="px-4 sm:px-6">
          <WorkspaceBackLink />
          {/* 1. Subtle breadcrumbs */}
          <nav
            className="mb-3 flex min-w-0 items-center gap-1.5 overflow-x-auto text-[11px] font-medium text-ink-muted [&>a]:shrink-0 [&>a]:min-h-8 [&>a]:inline-flex [&>a]:items-center [&>svg]:shrink-0"
            aria-label="Breadcrumb"
          >
            <Link
              to={coordinatorRoutes.programs}
              className="hover:text-brand-600"
            >
              Programs
            </Link>
            <ChevronRight size={10} className="text-ink-muted/50" />
            <Link
              to={coordinatorRoutes.program(classDetail.programId)}
              className="max-w-[150px] truncate hover:text-brand-600"
              title={classDetail.programName}
            >
              {classDetail.programName}
            </Link>
            <ChevronRight size={10} className="text-ink-muted/50" />
            <Link
              to={coordinatorRoutes.course(classDetail.courseId)}
              className="max-w-[150px] truncate hover:text-brand-600"
              title={classDetail.courseName}
            >
              {classDetail.courseName}
            </Link>
            <ChevronRight size={10} className="text-ink-muted/50" />
            <span
              className="max-w-[150px] truncate text-ink-muted"
              title={classDetail.name}
            >
              {classDetail.name}
            </span>
          </nav>

          {/* 2. Clear title hierarchy & 4. De-emphasized action */}
          <div className="flex flex-col items-start justify-between gap-3 min-[1000px]:flex-row">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <Users size={22} strokeWidth={2} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="min-w-0 max-w-full [overflow-wrap:anywhere] text-[22px] font-extrabold leading-tight text-brand-950">
                    {classDetail.name}
                  </h1>
                  <StatusBadge status={classDetail.status} />
                </div>
                <div className="mt-1.5 text-[13px] text-ink-muted">
                  {classDetail.courseName}{" "}
                  <span className="mx-1 text-line">|</span>{" "}
                  {classDetail.programName}
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!archived && (
                <Button
                  variant="secondary"
                  icon={Pencil}
                  size="sm"
                  onClick={() => setEditingClass(true)}
                >
                  Edit class
                </Button>
              )}
              <ActionMenu
                items={[
                  {
                    label: "Duplicate class",
                    icon: Copy,
                    onSelect: () => setDuplicatingClass(true),
                  },
                  ...(classDetail.canDeletePermanently
                    ? [
                        {
                          label: "Delete permanently",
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
                                ? "Archive unavailable: active enrollments"
                                : "Archive class",
                            icon: Archive,
                            disabled: classDetail.activeEnrollmentsCount > 0,
                            onSelect: () => {
                              setRemovalError(null);
                              setRemovalAction("archive");
                            },
                          },
                        ]
                      : [
                          {
                            label: "Deletion blocked by class history",
                            icon: Trash2,
                            tone: "danger" as const,
                            disabled: true,
                            onSelect: () => {},
                          },
                        ]),
                ]}
              />
            </div>
          </div>

          {/* 3. Compact metadata */}
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-ink">
            <div className="flex items-center gap-1.5">
              <Users size={14} className="text-ink-muted" />
              <span>
                <strong className="font-bold text-brand-950">
                  {classDetail.activeEnrollmentsCount}/{classDetail.capacity}
                </strong>{" "}
                enrolled
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarDays size={14} className="text-ink-muted" />
              <span>
                <strong className="font-bold text-brand-950">
                  {classDetail.sessionsCount}
                </strong>{" "}
                sessions
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <CalendarClock size={14} className="text-ink-muted" />
              {classDetail.startDate ? (
                <span className="font-medium">
                  {formatDate(classDetail.startDate, "DD MMM YYYY")}
                  {classDetail.endDate
                    ? ` – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                    : ""}
                </span>
              ) : (
                <span className="italic text-ink-muted">
                  Delivery period not set
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <UserRound size={14} className="text-ink-muted" />
              {classDetail.mentor ? (
                <span className="font-medium">
                  {classDetail.mentor.fullName}
                </span>
              ) : (
                <span className="italic text-ink-muted">No mentor</span>
              )}
            </div>
          </div>
        </div>

        {/* 5. Clear tab separation */}
        <nav
          className="mt-4 flex min-w-0 gap-2 overflow-x-auto px-4 sm:px-6"
          aria-label="Class workspace"
        >
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  openTab(tab.key);
                }}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-3 text-[13px] font-semibold transition-colors",
                  "after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:rounded-t-full",
                  isActive
                    ? "text-brand-700 after:bg-brand-600"
                    : "text-ink-muted hover:text-brand-950 hover:bg-brand-50/50 rounded-t-lg after:bg-transparent",
                )}
              >
                <Icon size={14} strokeWidth={2} />
                {tab.label}
                {tab.key === "sessions" && classDetail.sessionsCount > 0 && (
                  <span
                    className={cn(
                      "ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                      isActive
                        ? "bg-brand-100 text-brand-700"
                        : "bg-surface-muted text-ink-muted",
                    )}
                  >
                    {classDetail.sessionsCount}
                  </span>
                )}
                {tab.key === "students" &&
                  classDetail.activeEnrollmentsCount > 0 && (
                    <span
                      className={cn(
                        "ml-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                        isActive
                          ? "bg-brand-100 text-brand-700"
                          : "bg-surface-muted text-ink-muted",
                      )}
                    >
                      {classDetail.activeEnrollmentsCount}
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
            onAssignMentor={() => goToSetup("mentor")}
            onConfigureSchedule={() => goToSetup("schedule")}
            onGenerateSessions={() => goToSetup("generate")}
            onEditClass={() => setEditingClass(true)}
            onSwitchToSetup={() => goToSetup()}
            onSwitchToSessions={() => openTab("sessions")}
          />
        )}
        {activeTab === "setup" && (
          <ClassSetupTab
            key={`setup-${location.pathname}-${location.hash}`}
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onSessionsGenerated={() => {
              void queryClient.invalidateQueries({
                queryKey: coordinatorQueryKeys.classes.detail(classId),
              });
            }}
            onEditClass={() => setEditingClass(true)}
            onOpenSessions={() => openTab("sessions")}
            initialSection={
              location.pathname.endsWith("/mentor")
                ? "mentor"
                : location.pathname.endsWith("/schedule")
                  ? "schedule"
                  : location.hash.slice(1)
            }
          />
        )}
        {activeTab === "sessions" && (
          <ClassSessionsTab
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onGoToSetup={() => goToSetup()}
            onGenerateSessions={() => goToSetup("generate")}
          />
        )}
        {activeTab === "students" && (
          <div className="p-6">
            <ClassStudentsTab classDetail={classDetail} />
          </div>
        )}
      </div>

      {/* ─── Dialogs ─── */}
      <ClassEditorDialog
        open={editingClass}
        classItem={classDetail}
        courseId={classDetail.courseId}
        courseName={classDetail.courseName}
        onClose={() => setEditingClass(false)}
        onSaved={() =>
          handleFeedback({ tone: "success", text: "Class updated." })
        }
      />

      <DuplicateClassDialog
        open={duplicatingClass}
        sourceClass={classDetail}
        onClose={() => setDuplicatingClass(false)}
        onDuplicated={(result) => {
          setDuplicatingClass(false);
          const nextScope = new URLSearchParams(location.search);
          if (result.targetCourseId !== classDetail.courseId)
            nextScope.delete("programId");
          nextScope.set("courseId", String(result.targetCourseId));
          ["search", "status", "page"].forEach((key) => nextScope.delete(key));
          navigate(
            `${coordinatorRoutes.classSetup(result.createdClassId)}?${nextScope}`,
            { state: location.state },
          );
        }}
      />

      <ConfirmDialog
        open={removalAction !== null}
        title={
          removalAction === "delete"
            ? "Permanently delete class?"
            : "Archive class?"
        }
        description={
          removalAction === "delete"
            ? `"${classDetail.name}" has no learning or delivery history. This action cannot be undone.`
            : `"${classDetail.name}" will be removed from active operations while its history is preserved.`
        }
        confirmLabel={
          removalAction === "delete" ? "Delete permanently" : "Archive class"
        }
        tone={removalAction === "delete" ? "danger" : "secondary"}
        busy={removalBusy}
        error={removalError}
        onCancel={() => setRemovalAction(null)}
        onConfirm={() => void removeClass()}
      />

      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          {feedback.text}
        </Toast>
      )}
    </div>
  );
}
