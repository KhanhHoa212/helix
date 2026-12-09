import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  CalendarDays,
  ChevronLeft,
  Copy,
  Home,
  Pencil,
  Settings2,
  Trash2,
  Users,
} from "lucide-react";
import ActionMenu from "@/components/common/ActionMenu";
import { ErrorState, SkeletonState } from "@/components/common/AsyncStates";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import {
  SectionPillTabs,
  type SectionPillItem,
} from "@/components/common/SectionPillTabs";
import { Button, StatusBadge, Toast } from "@/components/ui";
import { useAcademicRoutes } from "@/features/coordinator/AcademicRoutesContext";
import { classesApi } from "@/features/coordinator/api/classesApi";
import { AcademicEntityLink as Link } from "@/features/coordinator/components/AcademicNavigation";
import ClassEditorDialog from "@/features/coordinator/components/ClassEditorDialog";
import ClassOverviewTab from "@/features/coordinator/components/ClassOverviewTab";
import ClassSessionsTab from "@/features/coordinator/components/ClassSessionsTab";
import ClassSetupTab from "@/features/coordinator/components/ClassSetupTab";
import ClassStudentsTab from "@/features/coordinator/components/ClassStudentsTab";
import DeleteWithContentsDialog from "@/features/coordinator/components/DeleteWithContentsDialog";
import DuplicateClassDialog from "@/features/coordinator/components/DuplicateClassDialog";
import {
  offersDeleteWithContents,
  useCanDeleteWithContents,
} from "@/features/coordinator/hooks/useCanDeleteWithContents";
import { coordinatorQueryKeys } from "@/features/coordinator/queryKeys";
import {
  AcademicNotice,
  formatAcademicMessage,
  type AcademicError,
  type AcademicFeedback as FeedbackMessage,
} from "@/features/coordinator/utils/academicMessage";
import { resolveClassDetailDisplayStatus } from "@/features/coordinator/utils/classDisplayStatus";
import { getClassWorkspaceState } from "@/features/coordinator/utils/classWorkspaceState";
import { normalizeApiError } from "@/shared/api/apiError";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { useTranslation } from "@/shared/i18n";
import { toast } from "@/shared/utils/toast";

type WorkspaceTab = "overview" | "sessions" | "students" | "settings";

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
    return <SkeletonState rows={6} />;
  }
  if (resource.error) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-8">
        <ErrorState error={resource.error} onRetry={resource.reload} />
      </div>
    );
  }
  const classDetail = resource.data;
  if (!classDetail) {
    return (
      <div className="rounded-2xl border border-line bg-surface p-8">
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
  const displayStatus = resolveClassDetailDisplayStatus(classDetail);

  const handleFeedback = (msg: FeedbackMessage) => {
    setFeedback(msg);
    onMutated?.();
  };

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

  const doneSessions = classDetail.completedSessionsCount ?? 0;
  const totalSessions = classDetail.nonCancelledSessionsCount ?? 0;

  const navItems: ReadonlyArray<SectionPillItem<WorkspaceTab>> = [
    {
      key: "sessions",
      label: t("academic:classWorkspace.sessions"),
      icon: CalendarDays,
      tone: "brand",
      count: classDetail.nonCancelledSessionsCount,
    },
    {
      key: "overview",
      label: t("academic:classWorkspace.overview"),
      icon: Home,
      tone: "sky",
      count: null,
    },
    {
      key: "students",
      label: t("academic:classWorkspace.students"),
      icon: Users,
      tone: "emerald",
      count: `${classDetail.activeEnrollmentsCount}/${classDetail.capacity}`,
    },
    {
      key: "settings",
      label: t("academic:classWorkspace.settings"),
      icon: Settings2,
      tone: "amber",
      count: null,
    },
  ];

  return (
    <div className="space-y-4">
      {/* 1 · Clean Class Header (1:1 parity with Student SessionWorkspacePage) */}
      <header
        aria-label={t("academic:classWorkspace.identity")}
        className="space-y-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
              <button
                type="button"
                onClick={() =>
                  navigate(`${routes.classes}${location.search}`, {
                    state: location.state,
                  })
                }
                className="inline-flex min-h-8 items-center gap-1 rounded-lg pr-1 font-medium text-ink-muted transition-colors hover:text-brand-700"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                {t("academic:classWorkspace.title")}
              </button>
              <span aria-hidden="true" className="text-ink-subtle">
                ·
              </span>
              <Link
                to={`${routes.course(classDetail.courseId)}?programId=${classDetail.programId}`}
                className="max-w-[240px] truncate hover:text-brand-700"
                title={classDetail.courseName}
              >
                {classDetail.courseName}
              </Link>
            </div>

            <div className="mt-0.5 flex flex-wrap items-center gap-2.5">
              <h1 className="m-0 min-w-0 max-w-full text-2xl font-bold leading-tight tracking-tight text-ink [overflow-wrap:anywhere]">
                {classDetail.name}
              </h1>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-brand-700">
                {doneSessions}/{totalSessions}{" "}
                {t("classSpace:classLessons").toLowerCase()}
              </span>
              <StatusBadge status={displayStatus} />
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            {classDetail.mentor?.fullName && (
              <p className="text-sm text-ink-muted">
                <span className="text-ink-subtle">
                  {t("classSpace:mentorLabel")}
                </span>{" "}
                <strong className="font-semibold text-ink">
                  {classDetail.mentor.fullName}
                </strong>
              </p>
            )}
            {!workspace.closed && (
              <Button
                variant="secondary"
                icon={Pencil}
                size="sm"
                onClick={() => setEditingClass(true)}
                className="h-9 rounded-xl"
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

        {/* 2 · Big Vibrant Squircle Icon Section Bar (1:1 Student Image 1) */}
        <SectionPillTabs
          ariaLabel={t("academic:classWorkspace.navigation")}
          items={navItems}
          active={activeTab}
          onChange={(tab) => openTab(tab)}
        />
      </header>

      {/* 3 · Tab Content */}
      <div key={activeTab} className="min-w-0">
        {activeTab === "sessions" && (
          <ClassSessionsTab
            key={classDetail.id}
            classDetail={classDetail}
            onFeedback={handleFeedback}
            onGoToSetup={() => goToSettings()}
            onGenerateSessions={() => goToSettings("generate")}
          />
        )}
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
        {activeTab === "students" && (
          <ClassStudentsTab classDetail={classDetail} />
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
