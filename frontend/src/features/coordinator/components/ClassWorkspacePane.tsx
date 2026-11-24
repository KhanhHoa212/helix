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
  ChevronRight,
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
      {/* ─── Sticky header ─── */}
      {/* ─── Compact Sticky header ─── */}
      <header
        aria-label={t("academic:classWorkspace.identity")}
        className="shrink-0 border-b border-line bg-white pt-2.5"
      >
        <div className="px-4 sm:px-6">
          {/* 1. Integrated Navigation: Stateful BackLink + Breadcrumbs */}
          <div className="mb-2 flex min-w-0 items-center gap-2 overflow-x-auto text-[11px] font-medium text-ink-muted">
            <WorkspaceBackLink className="shrink-0" />
            <nav
              className="flex min-w-0 items-center gap-1.5 overflow-x-auto text-[11px] font-medium text-ink-muted [&>a]:shrink-0 [&>a]:inline-flex [&>a]:items-center [&>svg]:shrink-0"
              aria-label={t("academic:classWorkspace.breadcrumb")}
            >
              <Link
                to={routes.programs}
                className="hover:text-brand-600"
              >
                {t("academic:programs.title")}
              </Link>
              <ChevronRight size={10} className="text-ink-muted/50" />
              <Link
                to={routes.program(classDetail.programId)}
                className="max-w-[150px] truncate hover:text-brand-600"
                title={classDetail.programName}
              >
                {classDetail.programName}
              </Link>
              <ChevronRight size={10} className="text-ink-muted/50" />
              <Link
                to={`${routes.course(classDetail.courseId)}?programId=${classDetail.programId}`}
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
          </div>

          {/* 2. Class Identity & Actions */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 min-w-0">
              <h1 className="min-w-0 max-w-full [overflow-wrap:anywhere] text-[18px] font-extrabold leading-snug text-brand-950 tracking-tight">
                {classDetail.name}
              </h1>
              <StatusBadge status={classDetail.status} />
              <AcademicPeriodHint
                progress={classDetail.timeProgress}
                status={classDetail.status}
              />
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!workspace.closed && (
                <Button
                  variant="secondary"
                  icon={Pencil}
                  size="sm"
                  onClick={() => setEditingClass(true)}
                  className="h-8 text-xs font-bold"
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
                                ? t(
                                    "academic:classWorkspace.archiveUnavailable",
                                  )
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

          {/* 3. Compact Meta Line */}
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
            <button
              type="button"
              onClick={() => openTab("students")}
              className="inline-flex items-center gap-1.5 hover:text-brand-700 transition-colors"
            >
              <Users size={12} className="text-slate-400" />
              <span className="font-semibold text-slate-700">
                {classDetail.activeEnrollmentsCount}/{classDetail.capacity}
              </span>{" "}
              {t("academic:classWorkspace.enrolledLabel")}
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() => openTab("sessions")}
              className="inline-flex items-center gap-1.5 hover:text-brand-700 transition-colors"
            >
              <CalendarDays size={12} className="text-slate-400" />
              <span className="font-semibold text-slate-700">
                {classDetail.nonCancelledSessionsCount}
              </span>{" "}
              {t("academic:classWorkspace.sessionWord", {
                count: classDetail.nonCancelledSessionsCount,
              })}
              {classDetail.cancelledSessionsCount > 0 && (
                <span className="text-[11px] text-slate-400">
                  {t("academic:classWorkspace.cancelledCount", {
                    count: classDetail.cancelledSessionsCount,
                  })}
                </span>
              )}
            </button>
            <span className="text-slate-300">·</span>
            <button
              type="button"
              onClick={() =>
                !workspace.closed ? openTab("settings", "period") : undefined
              }
              className={cn(
                "inline-flex items-center gap-1.5 transition-colors",
                !workspace.closed && "hover:text-brand-700",
              )}
            >
              <CalendarClock size={12} className="text-slate-400" />
              <span
                className={cn(
                  classDetail.startDate && classDetail.endDate
                    ? "text-slate-700 font-medium"
                    : "text-amber-800 font-medium bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200/60",
                )}
              >
                {classDetail.startDate && classDetail.endDate
                  ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : t("academic:classWorkspace.periodMissing")}
              </span>
            </button>
          </div>
        </div>

        {/* 4. Tab navigation */}
        <nav
          className="mt-2 flex min-w-0 gap-1 overflow-x-auto px-4 sm:px-6"
          aria-label={t("academic:classWorkspace.navigation")}
        >
          {getTabs().map((tab) => {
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
                  "relative flex shrink-0 items-center gap-2 whitespace-nowrap px-3 py-2.5 text-[13px] font-semibold transition-colors",
                  "after:absolute after:inset-x-0 after:bottom-0 after:h-[2.5px] after:rounded-t-full",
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
          navigate(
            `${routes.classSetup(result.createdClassId)}?${nextScope}`,
            { state: location.state },
          );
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
