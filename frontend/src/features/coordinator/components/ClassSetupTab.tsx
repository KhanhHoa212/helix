import {
  classClosureMessage,
  classSettingsStatus,
} from "@/features/coordinator/utils/classMessages";
import {
  formatAcademicMessage,
  type AcademicError,
} from "@/features/coordinator/utils/academicMessage";
import { useTranslation } from "@/shared/i18n";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Lock,
  Mail,
  Phone,
  Trash2,
  UserRound,
} from "lucide-react";
import { Button, Field, Modal, InlineNotice } from "@/components/ui";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import { CoordinatorSelectDropdown } from "@/features/coordinator/components/CoordinatorSelectDropdown";
import ClassScheduleDialog from "@/features/coordinator/components/ClassScheduleDialog";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import { classesApi } from "@/features/coordinator/api/classesApi";
import {
  coordinatorQueryKeys,
  invalidateAcademicOperations,
} from "@/features/coordinator/queryKeys";
import { ErrorState } from "@/components/common/AsyncStates";
import type {
  ClassDetail,
  ClassScheduleSlot,
  RebuildSessionsResult,
} from "@/features/coordinator/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import type { AcademicFeedback as FeedbackMessage } from "@/features/coordinator/utils/academicMessage";
import { cn } from "@/shared/utils/cn";
import {
  getClassWorkspaceState,
  type ClassSettingsSection,
} from "@/features/coordinator/utils/classWorkspaceState";

interface ClassSetupTabProps {
  classDetail: ClassDetail;
  onFeedback: (msg: FeedbackMessage) => void;
  onSessionsGenerated: (count: number) => void;
  onEditClass: () => void;
  onOpenSessions: () => void;
  initialSection?: string;
}

type ScheduleDialogMode = "schedule" | "generate" | "rebuild";

function SettingsSection({
  section,
  title,
  summary,
  status,
  open,
  onToggle,
  children,
}: {
  section: ClassSettingsSection;
  title: string;
  summary: string;
  status: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const panelId = useId();

  const getStatusBadgeTone = (s: string) => {
    switch (s) {
      case "Set":
      case "Assigned":
      case "Saved":
      case "Created":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "Not set":
      case "Not assigned":
      case "Needs review":
      case "Unavailable":
      case "Not scheduled":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "Locked":
        return "bg-slate-100 text-slate-700 border-slate-200";
      default:
        return "bg-surface-muted text-ink-muted border-line";
    }
  };

  return (
    <section
      data-setup-section={section}
      className="scroll-mt-4 overflow-hidden rounded-xl border border-line bg-white shadow-2xs"
    >
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
          className="flex w-full items-start justify-between gap-3 p-4 text-left hover:bg-surface-muted/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 sm:p-5"
        >
          <span className="min-w-0">
            <span className="block text-sm font-bold text-brand-950">
              {title}
            </span>
            <span className="mt-1 block text-xs font-normal leading-relaxed text-ink-muted">
              {summary}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold tracking-wide",
                getStatusBadgeTone(status),
              )}
            >
              {classSettingsStatus(status)}
            </span>
            <ChevronDown
              size={15}
              className={cn(
                "text-ink-muted transition-transform",
                open && "rotate-180",
              )}
            />
          </span>
        </button>
      </h3>
      <div
        id={panelId}
        hidden={!open}
        className="space-y-4 border-t border-line px-4 py-4 sm:px-5"
      >
        {open && children}
      </div>
    </section>
  );
}

export default function ClassSetupTab({
  classDetail,
  onFeedback,
  onSessionsGenerated,
  onEditClass,
  onOpenSessions,
  initialSection = "",
}: ClassSetupTabProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const workspace = getClassWorkspaceState(classDetail);
  const requestedSection =
    initialSection === "generate" ? "sessions" : initialSection;
  const [expanded, setExpanded] = useState<Set<string>>(
    () =>
      new Set([
        ...(!workspace.closed &&
        (workspace.context === "preparation" ||
          !workspace.hasPeriod ||
          !workspace.hasMentor ||
          !workspace.hasSessions)
          ? [
              ...(!workspace.hasPeriod ? ["period"] : []),
              ...(!workspace.hasMentor ? ["mentor"] : []),
              ...(!workspace.hasTemplate && !workspace.hasSessions
                ? ["schedule"]
                : []),
              ...(!workspace.hasSessions ? ["sessions"] : []),
            ]
          : []),
        ...(["period", "mentor", "schedule", "sessions"].includes(
          requestedSection,
        )
          ? [requestedSection]
          : []),
      ]),
  );
  const toggleSection = (section: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  const [mentorDialogOpen, setMentorDialogOpen] = useState(
    initialSection === "mentor" && workspace.canAssignMentor,
  );
  const [removingMentor, setRemovingMentor] = useState(false);
  const [scheduleDialogMode, setScheduleDialogMode] =
    useState<ScheduleDialogMode | null>(() => {
      if (!workspace.canEditTemplate) return null;
      if (initialSection === "schedule")
        return workspace.hasSessions ? "rebuild" : "schedule";
      if (
        initialSection === "generate" &&
        workspace.canGenerate &&
        !workspace.hasSessions
      )
        return "generate";
      return null;
    });
  const [mentorId, setMentorId] = useState(
    classDetail.mentor ? String(classDetail.mentor.id) : "",
  );
  const [busy, setBusy] = useState(false);
  const [mentorError, setMentorError] = useState<AcademicError>(null);
  const sectionRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const section = initialSection === "generate" ? "sessions" : initialSection;
    if (section)
      sectionRef.current
        ?.querySelector<HTMLElement>(
          `[data-setup-section="${["mentor", "schedule", "sessions"].includes(section) ? section : "period"}"]`,
        )
        ?.scrollIntoView({ block: "start" });
  }, [initialSection]);

  const operational = !workspace.closed;
  const hasBasicInfo = workspace.hasPeriod;
  const hasMentor = workspace.hasMentor;
  const hasSchedule = workspace.hasTemplate;
  const hasSessions = workspace.hasSessions;
  const allReadyForGeneration = workspace.canGenerate;

  const mentors = useApiResource(
    (signal) =>
      classesApi.availableMentors({ classId: classDetail.id }, { signal }),
    [],
    {
      queryKey: coordinatorQueryKeys.classes.mentors(classDetail.id),
      enabled: mentorDialogOpen,
    },
  );
  const selectedMentor = mentors.data?.find(
    (mentor) => String(mentor.id) === mentorId,
  );

  const canRemoveMentor = workspace.canAssignMentor && !hasSessions;

  const disableRemoveReason = workspace.started
    ? t("academic:classSettings.removeStarted")
    : !canRemoveMentor
      ? t("academic:classSettings.removeGenerated")
      : undefined;

  const saveMentor = async () => {
    if (
      !workspace.canAssignMentor ||
      !mentorId ||
      busy ||
      mentors.loading ||
      mentors.error ||
      !selectedMentor ||
      !selectedMentor.isAvailable
    )
      return;
    setBusy(true);
    setMentorError(null);
    try {
      await classesApi.assignMentor(classDetail.id, Number(mentorId));
      setMentorDialogOpen(false);
      onFeedback({
        tone: "success",
        text: { key: "classSettings.mentorSaved" },
      });
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setMentorError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const removeMentor = async () => {
    if (!classDetail.mentor || busy) return;
    if (!canRemoveMentor) {
      setMentorError({ key: "classSettings.removeChanged" });
      return;
    }
    setBusy(true);
    setMentorError(null);
    try {
      await classesApi.removeMentor(classDetail.id);
      setRemovingMentor(false);
      onFeedback({
        tone: "success",
        text: { key: "classSettings.mentorRemoved" },
      });
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setMentorError(normalizeApiError(error));
    } finally {
      setBusy(false);
    }
  };

  const handleSessionsGenerated = async (count: number) => {
    setScheduleDialogMode(null);
    onFeedback({
      tone: "success",
      text: { key: "classSettings.generated", values: { count } },
    });
    await invalidateAcademicOperations(queryClient);
    onSessionsGenerated(count);
  };

  const handleScheduleSaved = async (input: {
    startDate: string;
    endDate: string;
    slots: ClassScheduleSlot[];
  }) => {
    await classesApi.update(classDetail.id, {
      courseId: classDetail.courseId,
      name: classDetail.name,
      capacity: classDetail.capacity,
      status: classDetail.status,
      mentorId: classDetail.mentor?.id ?? null,
      startDate: input.startDate,
      endDate: input.endDate,
      schedulePattern: null,
      scheduleSlots: input.slots,
    });
    setScheduleDialogMode(null);
    onFeedback({
      tone: "success",
      text: { key: "classSettings.weeklySaved" },
    });
    await invalidateAcademicOperations(queryClient);
  };

  const handleTimetableRebuilt = async (result: RebuildSessionsResult) => {
    setScheduleDialogMode(null);
    onFeedback({
      tone: "success",
      text: result.deletedSessionsCount
        ? {
            key: "classSessions.rebuilt",
            values: {
              deleted: result.deletedSessionsCount,
              created: result.createdSessionsCount,
            },
          }
        : { key: "classSettings.configUpdated" },
    });
    await invalidateAcademicOperations(queryClient);
  };

  return (
    <div ref={sectionRef} className="min-w-0 p-4 pb-16 sm:p-5 sm:pb-16">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-brand-950">
          {t("academic:classSettings.title")}
        </h2>
        <p className="mt-1 text-sm text-ink-muted">
          {workspace.closed
            ? t("academic:classSettings.closedIntro", {
                reason: classClosureMessage(workspace.closedReasonCode),
              })
            : workspace.started
              ? t("academic:classSettings.startedIntro")
              : workspace.draftProgram
                ? t("academic:classSettings.draftIntro")
                : t("academic:classSettings.intro")}
        </p>
      </div>
      <div className="space-y-3">
        <SettingsSection
          section="period"
          title={t("academic:classSettings.periodTitle")}
          summary={
            hasBasicInfo
              ? t("academic:classSettings.periodCapacity", {
                  start: formatDate(classDetail.startDate, "DD MMM YYYY"),
                  end: formatDate(classDetail.endDate, "DD MMM YYYY"),
                  capacity: classDetail.capacity,
                })
              : t("academic:classSettings.noPeriodCapacity", {
                  capacity: classDetail.capacity,
                })
          }
          status={
            workspace.closed
              ? "Reference"
              : hasBasicInfo
                ? "Set"
                : classDetail.startDate || classDetail.endDate
                  ? "Needs review"
                  : "Not set"
          }
          open={expanded.has("period")}
          onToggle={() => toggleSection("period")}
        >
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-ink-muted">
                {t("academic:classNav.period")}
              </dt>
              <dd className="mt-1 font-medium text-ink">
                {hasBasicInfo
                  ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : t("academic:classSettings.noDates")}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">
                {t("academic:fields.capacity")}
              </dt>
              <dd className="mt-1 font-medium text-ink">
                {t("academic:classSettings.capacitySummary", {
                  capacity: classDetail.capacity,
                  enrolled: classDetail.activeEnrollmentsCount,
                })}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-ink-muted">
            {workspace.started
              ? t("academic:classSettings.lockedDates")
              : hasSessions
                ? t("academic:classSettings.replaceDatesHint")
                : t("academic:classSettings.periodFirst")}
          </p>
          {operational && (
            <Button size="sm" variant="secondary" onClick={onEditClass}>
              {hasBasicInfo
                ? t("academic:classSettings.editInfo")
                : t("academic:classOverview.setPeriod")}
            </Button>
          )}
        </SettingsSection>

        <SettingsSection
          section="mentor"
          title={t("academic:classOverview.classMentor")}
          summary={
            classDetail.mentor?.fullName || t("academic:classes.noMentor")
          }
          status={
            workspace.closed
              ? "Reference"
              : workspace.started
                ? "Locked"
                : classDetail.mentor && classDetail.mentorAvailable === false
                  ? "Unavailable"
                  : hasMentor
                    ? "Assigned"
                    : "Not assigned"
          }
          open={expanded.has("mentor")}
          onToggle={() => toggleSection("mentor")}
        >
          {classDetail.mentor && classDetail.mentorAvailable === false && (
            <InlineNotice
              tone="warning"
              title={t("academic:classSettings.mentorUnavailable")}
            >
              {workspace.started
                ? t("academic:classSettings.startedMentorHint")
                : t("academic:classSettings.inactiveMentorHint")}
            </InlineNotice>
          )}
          {classDetail.mentor ? (
            <div className="flex min-w-0 items-start gap-3">
              <UserRound size={18} className="mt-1 shrink-0 text-brand-600" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink">
                  {classDetail.mentor.fullName}
                </p>
                <a
                  href={`mailto:${classDetail.mentor.email}`}
                  className="mt-1 flex min-h-8 items-center gap-1.5 break-all text-xs text-brand-700 hover:underline"
                >
                  <Mail size={12} className="shrink-0" />
                  {classDetail.mentor.email}
                </a>
                {classDetail.mentor.phone && (
                  <a
                    href={`tel:${classDetail.mentor.phone}`}
                    className="flex min-h-8 items-center gap-1.5 text-xs text-ink-muted"
                  >
                    <Phone size={12} />
                    {classDetail.mentor.phone}
                  </a>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              {t("academic:classSettings.mentorHint")}
            </p>
          )}
          {workspace.canAssignMentor ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant={hasMentor ? "secondary" : "primary"}
                  onClick={() => {
                    setMentorId(
                      classDetail.mentor ? String(classDetail.mentor.id) : "",
                    );
                    setMentorError(null);
                    setMentorDialogOpen(true);
                  }}
                >
                  {classDetail.mentor
                    ? t("academic:classSettings.reassignMentor")
                    : t("academic:classOverview.assignMentor")}
                </Button>
                {hasMentor && (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    disabled={!canRemoveMentor}
                    title={disableRemoveReason}
                    onClick={() => {
                      setMentorError(null);
                      setRemovingMentor(true);
                    }}
                  >
                    {t("academic:classSettings.removeMentor")}
                  </Button>
                )}
              </div>
              {hasMentor && !canRemoveMentor && (
                <p className="text-xs text-ink-muted">
                  {t("academic:classSettings.removeBlocked")}
                </p>
              )}
              {workspace.started && (
                <p className="text-xs text-ink-muted">
                  {t("academic:classSettings.startedReassignHint")}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-surface-muted p-3 text-xs leading-relaxed text-ink-muted">
              <p className="flex items-center gap-1.5">
                <Lock size={13} className="shrink-0" />
                {workspace.closed
                  ? t("academic:classSettings.referenceMentor")
                  : workspace.started
                    ? t("academic:classSettings.lockedMentor")
                    : t("academic:classSettings.mentorUnavailableState")}
              </p>
              {operational && workspace.started && (
                <button
                  type="button"
                  onClick={onOpenSessions}
                  className="mt-2 min-h-8 font-semibold text-brand-700 hover:underline"
                >
                  {t("academic:classSettings.changeSessionMentor")}
                </button>
              )}
            </div>
          )}
        </SettingsSection>

        <SettingsSection
          section="schedule"
          title={t("academic:classSettings.weeklyTitle")}
          summary={
            hasSchedule
              ? t("academic:classSettings.weeklyCount", {
                  count: classDetail.scheduleSlots!.length,
                })
              : classDetail.schedulePattern?.trim()
                ? t("academic:classSettings.legacySummary")
                : t("academic:classSettings.noTemplateSummary")
          }
          status={
            workspace.closed ? "Reference" : hasSchedule ? "Saved" : "Not set"
          }
          open={expanded.has("schedule")}
          onToggle={() => toggleSection("schedule")}
        >
          <p className="text-xs leading-relaxed text-ink-muted">
            {hasSessions && !workspace.started && !workspace.closed
              ? t("academic:classSettings.replaceWeeklyHint")
              : t("academic:classSettings.weeklyExplainer")}
          </p>
          {hasSchedule || classDetail.schedulePattern?.trim() ? (
            <div className="rounded-lg bg-surface-muted p-3">
              <ScheduleSummary
                pattern={classDetail.schedulePattern}
                slots={classDetail.scheduleSlots}
              />
            </div>
          ) : (
            <p className="text-sm text-ink-muted">
              {t("academic:classSettings.noWeekly")}
            </p>
          )}
          {!hasSchedule && classDetail.schedulePattern?.trim() && (
            <p className="text-xs text-ink-muted">
              {t("academic:classSettings.structuredHint")}
            </p>
          )}
          {workspace.started && !workspace.closed && (
            <p className="text-xs text-ink-muted">
              {t("academic:classSettings.lockedWeekly")}
            </p>
          )}
          {workspace.canEditTemplate ? (
            <Button
              size="sm"
              variant={hasSchedule ? "secondary" : "primary"}
              icon={CalendarDays}
              onClick={() =>
                setScheduleDialogMode(hasSessions ? "rebuild" : "schedule")
              }
            >
              {hasSessions
                ? t("academic:classSettings.replace")
                : hasSchedule
                  ? t("academic:classSettings.editSchedule")
                  : t("academic:classSettings.configureSchedule")}
            </Button>
          ) : (
            !workspace.closed &&
            !workspace.started && (
              <p className="text-xs text-ink-muted">
                {t("academic:classSettings.periodBeforeWeekly")}
              </p>
            )
          )}
        </SettingsSection>

        <SettingsSection
          section="sessions"
          title={t("academic:classSettings.datedTitle")}
          summary={t("academic:classSettings.sessionsSummary", {
            remaining: classDetail.nonCancelledSessionsCount,
            done: classDetail.completedSessionsCount,
            cancelled: classDetail.cancelledSessionsCount,
          })}
          status={
            workspace.closed
              ? "History"
              : workspace.started
                ? "Individual edits"
                : hasSessions
                  ? "Created"
                  : "Not scheduled"
          }
          open={expanded.has("sessions")}
          onToggle={() => toggleSection("sessions")}
        >
          {hasSessions ? (
            <>
              <p className="text-sm text-ink">
                {t("academic:classSettings.timetableCount", {
                  count: classDetail.nonCancelledSessionsCount,
                })}
              </p>
              <p className="text-xs text-ink-muted">
                {t("academic:classSettings.reviewSessions")}
                {workspace.started
                  ? t("academic:classSettings.adjustFuture")
                  : t("academic:classSettings.replacePlan")}
              </p>
              {classDetail.canRebuildSessions &&
                !workspace.closed &&
                !workspace.started && (
                  <p className="text-xs text-ink-muted">
                    {t("academic:classSettings.rebuildHint")}
                  </p>
                )}
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              {t("academic:classSettings.noSessions")}
            </p>
          )}
          {!hasSessions && !workspace.closed && !workspace.started && (
            <>
              <ul
                className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-muted"
                aria-label={t("academic:classSettings.prerequisites")}
              >
                {[
                  { label: t("academic:classNav.period"), done: hasBasicInfo },
                  {
                    label: t("academic:classSettings.mentorAssigned"),
                    done: hasMentor,
                  },
                  {
                    label: t("academic:classSettings.structuredSlots"),
                    done: hasSchedule,
                  },
                ].map((item) => (
                  <li key={item.label} className="flex items-center gap-1.5">
                    {item.done ? (
                      <CheckCircle2 size={13} className="text-emerald-600" />
                    ) : (
                      <span className="h-3 w-3 rounded-full border border-line" />
                    )}
                    {item.label}
                  </li>
                ))}
              </ul>
              {!allReadyForGeneration && (
                <p className="text-xs text-ink-muted">
                  {!hasBasicInfo || !hasMentor || !hasSchedule
                    ? t("academic:classSettings.incomplete")
                    : t("academic:classSettings.unavailable")}
                </p>
              )}
            </>
          )}
          {workspace.started && !workspace.closed && (
            <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-xs text-ink-muted">
              <Lock size={13} className="mt-0.5 shrink-0" />
              {t("academic:classSettings.bulkLocked")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {!hasSessions && !workspace.closed && !workspace.started && (
              <Button
                size="sm"
                icon={CalendarPlus}
                disabled={!allReadyForGeneration}
                onClick={() => setScheduleDialogMode("generate")}
              >
                {t("academic:classSessions.generate")}
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={onOpenSessions}>
              {workspace.closed
                ? t("academic:classOverview.viewHistory")
                : t("academic:classSettings.openTimetable")}
            </Button>
          </div>
        </SettingsSection>
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {/* Mentor assign modal */}
      <Modal
        open={mentorDialogOpen}
        title={
          hasMentor
            ? t("academic:classSettings.reassignMentor")
            : t("academic:classOverview.assignMentor")
        }
        description={t("academic:classSettings.chooseMentor", {
          name: classDetail.name,
        })}
        onClose={busy ? undefined : () => setMentorDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setMentorDialogOpen(false)}
            >
              {t("academic:actions.cancel")}
            </Button>
            <Button
              disabled={
                busy ||
                !workspace.canAssignMentor ||
                mentors.loading ||
                Boolean(mentors.error) ||
                !selectedMentor ||
                !selectedMentor.isAvailable
              }
              onClick={saveMentor}
            >
              {busy
                ? t("academic:actions.saving")
                : t("academic:classSettings.saveAssignment")}
            </Button>
          </>
        }
      >
        {mentorError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {formatAcademicMessage(mentorError)}
          </p>
        )}
        {mentors.loading && (
          <p role="status" className="mb-3 text-sm text-ink-muted">
            {t("academic:classSettings.checkingMentors")}
          </p>
        )}
        {mentors.error && (
          <ErrorState error={mentors.error} onRetry={mentors.reload} />
        )}
        {!mentors.loading && !mentors.error && mentors.data?.length === 0 && (
          <p className="mb-3 text-sm text-ink-muted">
            {t("academic:classSettings.noMentors")}
          </p>
        )}
        <Field label={t("academic:fields.mentor")} required>
          <CoordinatorSelectDropdown<string>
            ariaLabel={t("academic:fields.mentor")}
            value={mentorId}
            disabled={mentors.loading || Boolean(mentors.error) || busy}
            onChange={setMentorId}
            placeholder={t("academic:classSettings.selectMentor")}
            size="lg"
            matchTriggerWidth
            buttonClassName="min-h-11 !rounded-sm border-line-dark font-normal text-ink"
            options={[
              { value: "", label: t("academic:classSettings.selectMentor") },
              ...(mentors.data || []).map((mentor) => ({
                value: String(mentor.id),
                disabled: !mentor.isAvailable,
                label:
                  t("academic:classes.mentorOption", {
                    name: mentor.fullName || mentor.name,
                    count: mentor.assignedClassesCount ?? 0,
                  }) +
                  (mentor.isAvailable
                    ? ""
                    : ` — ${mentor.unavailableReason || t("academic:classSettings.conflict")}`),
              })),
            ]}
          />
        </Field>
      </Modal>

      {/* Remove mentor confirm */}
      <ConfirmDialog
        open={removingMentor}
        title={t("academic:classSettings.removeTitle")}
        description={t("academic:classSettings.removeHint")}
        error={formatAcademicMessage(mentorError)}
        confirmLabel={t("academic:classSettings.removeMentor")}
        busy={busy}
        onCancel={() => setRemovingMentor(false)}
        onConfirm={removeMentor}
      />

      {/* Schedule & generate dialog */}
      {scheduleDialogMode && (
        <ClassScheduleDialog
          open
          mode={scheduleDialogMode}
          classId={classDetail.id}
          className={classDetail.name}
          expectedClassUpdatedAt={classDetail.updatedAt}
          programStartDate={classDetail.programStartDate}
          programEndDate={classDetail.programEndDate}
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          scheduleSlots={classDetail.scheduleSlots}
          onClose={() => setScheduleDialogMode(null)}
          onSaveSchedule={handleScheduleSaved}
          onGenerated={handleSessionsGenerated}
          onRebuilt={handleTimetableRebuilt}
        />
      )}
    </div>
  );
}
