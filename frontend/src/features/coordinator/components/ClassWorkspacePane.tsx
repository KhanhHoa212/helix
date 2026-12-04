import { AcademicNotice } from "@/features/coordinator/utils/academicMessage";
import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { translate } from "@/shared/i18n/config";
import { useTranslation } from "@/shared/i18n";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarClock,
  CalendarDays,
  Copy,
  Home,
  Pencil,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "@/shared/utils/toast";
import { Button, StatusBadge, Toast } from "@/components/ui";
import ActionMenu from "@/components/common/ActionMenu";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import DeleteWithContentsDialog from "@/features/coordinator/components/DeleteWithContentsDialog";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { ErrorState, LoadingState } from "@/components/common/AsyncStates";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import AcademicPeriodHint from "@/features/coordinator/components/AcademicPeriodHint";
import DuplicateClassDialog from "@/features/coordinator/components/DuplicateClassDialog";
import {
  AcademicEntityLink as Link,
  WorkspaceBackLink,
} from "@/features/coordinator/components/AcademicNavigation";
import { getClassWorkspaceState } from "@/features/coordinator/utils/classWorkspaceState";
import ClassOverviewTab from "@/features/coordinator/components/ClassOverviewTab";
import ClassSetupTab from "@/features/coordinator/components/ClassSetupTab";
import ClassSessionsTab from "@/features/coordinator/components/ClassSessionsTab";
import ClassStudentsTab from "@/features/coordinator/components/ClassStudentsTab";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { cn } from "@/shared/utils/cn";
import type { AcademicFeedback as FeedbackMessage } from "@/features/coordinator/utils/academicMessage";
import { formatDate } from "@/shared/utils/date";
import { useLocation, useNavigate } from "react-router-dom";

type WorkspaceTab = "overview" | "sessions" | "students" | "settings";

const getTabs = (): {
  key: WorkspaceTab;
  label: string;
  icon: React.ElementType;
}[] => [
  {
    key: "overview",
    label: translate("academic:classWorkspace.overview"),
    icon: Home,
  },
  {
    key: "sessions",
    label: translate("academic:classWorkspace.sessions"),
    icon: CalendarClock,
  },
  {
    key: "students",
    label: translate("academic:classWorkspace.students"),
    icon: Users,
  },
  {
    key: "settings",
    label: translate("academic:classWorkspace.settings"),
    icon: Settings2,
  },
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
  const { t } = useTranslation();
  const routes = useAcademicRoutes();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const canDeleteWithContents = useCanDeleteWithContents();
  const activeTab = initialTab;
  const [editingClass, setEditingClass] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  const [duplicatingClass, setDuplicatingClass] = useState(false);
  const [removalAction, setRemovalAction] = useState<
    "archive" | "delete" | null
  >(null);
  const [deletingWithContents, setDeletingWithContents] = useState(false);
  const [removalBusy, setRemovalBusy] = useState(false);
  const [removalError, setRemovalError] = useState<AcademicError>(null);

  const resource = useApiResource(
    (signal) => classesApi.get(classId, { signal }),
    [classId],
    { queryKey: coordinatorQueryKeys.classes.detail(classId) },
  );

  if (resource.loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <LoadingState label={t("academic:classWorkspace.loading")} />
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
        <ErrorState
          error={{ message: t("academic:classWorkspace.notFound") }}
        />
      </div>
    );
  }

  const archived =
    classDetail.status === "Archived" ||
    classDetail.courseStatus === "Archived" ||
    classDetail.programStatus === "Completed" ||
    classDetail.programStatus === "Archived";
  const workspace = getClassWorkspaceState(classDetail);

  const handleFeedback = (msg: FeedbackMessage) => {
    setFeedback(msg);
    onMutated?.();
  };

  // URL is the single source of truth for tabs and targeted Settings actions.
  const openTab = (tab: WorkspaceTab, section = "") => {
    const path =
      tab === "settings"
        ? routes.classSettings(classId)
        : tab === "sessions"
          ? routes.classSessions(classId)
          : tab === "students"
            ? routes.classStudents(classId)
            : routes.class(classId);
    navigate(`${path}${location.search}${section ? `#${section}` : ""}`, {
      state: location.state,
    });
  };
  const goToSettings = (section = "") => openTab("settings", section);

  const completeDeleteWithContents = async (name: string) => {
    setDeletingWithContents(false);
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
      <AcademicNotice
        message={{ key: "deleteAll.deleted.class", values: { name } }}
      />,
    );
    navigate(`${routes.classes}${location.search}`, {
      state: location.state,
    });
  };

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
        removalAction === "delete" ? (
          <AcademicNotice
            message={{
              key: "classWorkspace.deleted",
              values: { name: classDetail.name },
            }}
          />
        ) : (
          <AcademicNotice
            message={{
              key: "classWorkspace.archived",
              values: { name: classDetail.name },
            }}
          />
        ),
      );
      navigate(`${routes.classes}${location.search}`, {
        state: location.state,
      });
    } catch (error) {
      setRemovalError(normalizeApiError(error));
      setRemovalBusy(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header in the shape of the mentor and student class workspaces: path, class, roster, then the views. */}
      <header
        aria-label={t("academic:classWorkspace.identity")}
        className="shrink-0 px-4 pb-2 pt-3 sm:px-6"
      >
        <div className="mb-1.5 flex min-w-0 items-center gap-2 overflow-x-auto text-xs text-ink-muted">
          <WorkspaceBackLink className="shrink-0" />
          <nav
            className="flex min-w-0 items-center gap-1.5 overflow-x-auto [&>a]:inline-flex [&>a]:shrink-0 [&>a]:items-center"
            aria-label={t("academic:classWorkspace.breadcrumb")}
          >
            <Link to={routes.programs} className="hover:text-brand-700">
              {t("academic:programs.title")}
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              to={routes.program(classDetail.programId)}
              className="max-w-[180px] truncate hover:text-brand-700"
              title={classDetail.programName}
            >
              {classDetail.programName}
            </Link>
            <span aria-hidden="true">/</span>
            <Link
              to={`${routes.course(classDetail.courseId)}?programId=${classDetail.programId}`}
              className="max-w-[180px] truncate hover:text-brand-700"
              title={classDetail.courseName}
            >
              {classDetail.courseName}
            </Link>
          </nav>
        </div>

        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="min-w-0 max-w-full text-xl font-semibold text-ink [overflow-wrap:anywhere]">
              {classDetail.name}
            </h1>
            <StatusBadge status={classDetail.status} />
            <button
              type="button"
              onClick={() => openTab("students")}
              className="inline-flex items-center gap-1.5 rounded-md text-xs text-ink-muted transition-colors hover:text-brand-700"
            >
              <Users className="size-4" />
              {classDetail.activeEnrollmentsCount} / {classDetail.capacity}{" "}
              {t("academic:classWorkspace.enrolledLabel")}
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {!workspace.closed && (
              <Button
                variant="secondary"
                icon={Pencil}
                size="sm"
                onClick={() => setEditingClass(true)}
                className="h-10 rounded-xl text-xs"
              >
                {t("academic:classes.edit")}
              </Button>
            )}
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
                // A class with history cannot be deleted plainly; Admin and Coordinator may delete it with its contents.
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
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="size-3.5" />
              {classDetail.nonCancelledSessionsCount}{" "}
              {t("academic:classWorkspace.sessionWord", {
                count: classDetail.nonCancelledSessionsCount,
              })}
              {classDetail.cancelledSessionsCount > 0 && (
                <span className="text-ink-subtle">
                  {t("academic:classWorkspace.cancelledCount", {
                    count: classDetail.cancelledSessionsCount,
                  })}
                </span>
              )}
            </span>
            {workspace.closed ? (
              <span className="inline-flex items-center gap-1.5">
                <CalendarClock className="size-3.5" />
                {classDetail.startDate && classDetail.endDate
                  ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : t("academic:classWorkspace.periodMissing")}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => openTab("settings", "period")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md transition-colors hover:text-brand-700",
                  !(classDetail.startDate && classDetail.endDate) &&
                    "rounded border border-amber-200/60 bg-amber-50 px-1.5 py-0.5 text-amber-800",
                )}
              >
                <CalendarClock className="size-3.5" />
                {classDetail.startDate && classDetail.endDate
                  ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : t("academic:classWorkspace.periodMissing")}
              </button>
            )}
            <AcademicPeriodHint
              progress={classDetail.timeProgress}
              status={classDetail.status}
            />
          </div>

          <nav
            aria-label={t("academic:classWorkspace.navigation")}
            className="flex min-w-0 max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-line bg-white p-1"
          >
            {getTabs().map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              const count =
                tab.key === "sessions"
                  ? classDetail.sessionsCount
                  : tab.key === "students"
                    ? classDetail.activeEnrollmentsCount
                    : null;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => openTab(tab.key)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2 text-xs transition-colors sm:px-3",
                    isActive
                      ? "bg-brand-50 font-semibold text-brand-800"
                      : "text-ink-muted hover:bg-slate-100",
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span>{tab.label}</span>
                  {count !== null && (
                    <span
                      className={cn(
                        "text-xs tabular-nums",
                        !isActive && "hidden sm:inline",
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* ─── Tab content area ─── */}
      <div
        key={activeTab}
        className="min-h-0 flex-1 overflow-y-auto bg-transparent"
      >
        {activeTab === "overview" && (
          <ClassOverviewTab
            classDetail={classDetail}
            onAssignMentor={() => goToSettings("mentor")}
            onConfigureSchedule={() => goToSettings("schedule")}
            onGenerateSessions={() => goToSettings("generate")}
            onEditClass={() => setEditingClass(true)}
            onSwitchToSettings={(section) => goToSettings(section)}
            onSwitchToSessions={() => openTab("sessions")}
            onSwitchToStudents={() => openTab("students")}
          />
        )}
        {activeTab === "settings" && (
          <ClassSetupTab
            key={`settings-${location.pathname}-${location.hash}`}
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
            key={classDetail.id}
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onGoToSetup={() => goToSettings()}
            onGenerateSessions={() => goToSettings("generate")}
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
          if (result.targetCourseId !== classDetail.courseId)
            nextScope.delete("programId");
          nextScope.set("courseId", String(result.targetCourseId));
          ["search", "status", "page"].forEach((key) => nextScope.delete(key));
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

      {feedback && (
        <Toast tone={feedback.tone} onClose={() => setFeedback(null)}>
          <AcademicNotice message={feedback.text} />
        </Toast>
      )}
    </div>
  );
}
