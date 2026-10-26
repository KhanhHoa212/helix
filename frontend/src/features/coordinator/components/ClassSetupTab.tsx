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
import type { FeedbackMessage } from "@/shared/types/api";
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
              {status}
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
  const [mentorError, setMentorError] = useState<string | null>(null);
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
    ? "Class delivery has started. Change the mentor of an individual upcoming session instead."
    : !canRemoveMentor
      ? "Cannot remove mentor because sessions have already been generated."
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
      onFeedback({ tone: "success", text: "Mentor assignment updated." });
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setMentorError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const removeMentor = async () => {
    if (!classDetail.mentor || busy) return;
    if (!canRemoveMentor) {
      setMentorError(
        "Class configuration changed. Review mentor assignment before removing it.",
      );
      return;
    }
    setBusy(true);
    setMentorError(null);
    try {
      await classesApi.removeMentor(classDetail.id);
      setRemovingMentor(false);
      onFeedback({ tone: "success", text: "Mentor removed from the class." });
      await invalidateAcademicOperations(queryClient);
    } catch (error) {
      setMentorError(normalizeApiError(error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSessionsGenerated = async (count: number) => {
    setScheduleDialogMode(null);
    onFeedback({
      tone: "success",
      text: `${count} session${count === 1 ? "" : "s"} generated.`,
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
      text: "Weekly schedule saved. Existing dated sessions are unchanged; manage or rebuild them in Sessions.",
    });
    await invalidateAcademicOperations(queryClient);
  };

  const handleTimetableRebuilt = async (result: RebuildSessionsResult) => {
    setScheduleDialogMode(null);
    onFeedback({
      tone: "success",
      text: result.deletedSessionsCount
        ? `${result.deletedSessionsCount} unused sessions replaced with ${result.createdSessionsCount} new sessions. Cancelled history was kept.`
        : "Timetable configuration updated without recreating sessions.",
    });
    await invalidateAcademicOperations(queryClient);
  };

  return (
    <div ref={sectionRef} className="min-w-0 p-4 pb-16 sm:p-5 sm:pb-16">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-brand-950">Class settings</h2>
        <p className="mt-1 text-sm text-ink-muted">
          {workspace.closed
            ? `${workspace.closedReason} Configuration is retained for reference.`
            : workspace.started
              ? "Manage individual sessions for delivery changes. The class mentor and bulk generation are locked."
              : workspace.draftProgram
                ? "Prepare the class while its program is in draft. Missing configuration is preparation work."
                : "Set the delivery period, assign a mentor, configure the weekly schedule, then generate sessions."}
        </p>
      </div>
      <div className="space-y-3">
        <SettingsSection
          section="period"
          title="Class information & delivery period"
          summary={
            hasBasicInfo
              ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")} · ${classDetail.capacity} seats`
              : `Delivery period not set · ${classDetail.capacity} seats`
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
              <dt className="text-xs text-ink-muted">Delivery period</dt>
              <dd className="mt-1 font-medium text-ink">
                {hasBasicInfo
                  ? `${formatDate(classDetail.startDate, "DD MMM YYYY")} – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                  : "Start and end dates are not set."}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-ink-muted">Capacity</dt>
              <dd className="mt-1 font-medium text-ink">
                {classDetail.capacity} seats ·{" "}
                {classDetail.activeEnrollmentsCount} active enrollments
              </dd>
            </div>
          </dl>
          <p className="text-xs text-ink-muted">
            {workspace.started
              ? "The start date is locked. Extend the end date if needed, then add or adjust future sessions individually."
              : hasSessions
                ? "Use Review and replace timetable below to change the period and weekly pattern together."
                : "Set the delivery period before preparing the timetable."}
          </p>
          {operational && (
            <Button size="sm" variant="secondary" onClick={onEditClass}>
              {hasBasicInfo ? "Edit class information" : "Set delivery period"}
            </Button>
          )}
        </SettingsSection>

        <SettingsSection
          section="mentor"
          title="Class mentor"
          summary={classDetail.mentor?.fullName || "No mentor assigned"}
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
            <InlineNotice tone="warning" title="Assigned mentor unavailable">
              {workspace.started
                ? "Teaching has started. Review the instructors of individual future sessions; the class mentor is locked."
                : "This account is not an active mentor. Select an available mentor before generating sessions."}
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
              A class mentor is required for bulk session generation. Each dated
              session has its own instructor.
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
                  {classDetail.mentor ? "Reassign" : "Assign mentor"}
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
                    Remove mentor
                  </Button>
                )}
              </div>
              {hasMentor && !canRemoveMentor && (
                <p className="text-xs text-ink-muted">
                  The mentor cannot be removed while non-cancelled sessions
                  exist. Reassignment is checked against the timetable.
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-surface-muted p-3 text-xs leading-relaxed text-ink-muted">
              <p className="flex items-center gap-1.5">
                <Lock size={13} className="shrink-0" />
                {workspace.closed
                  ? "Class-level assignment is retained for reference."
                  : workspace.started
                    ? "Class-level reassignment is locked after teaching starts."
                    : "Class-level assignment is unavailable in the current state."}
              </p>
              {operational && workspace.started && (
                <button
                  type="button"
                  onClick={onOpenSessions}
                  className="mt-2 min-h-8 font-semibold text-brand-700 hover:underline"
                >
                  Change an individual session instructor →
                </button>
              )}
            </div>
          )}
        </SettingsSection>

        <SettingsSection
          section="schedule"
          title="Weekly schedule template"
          summary={
            hasSchedule
              ? `${classDetail.scheduleSlots!.length} weekly slot${classDetail.scheduleSlots!.length === 1 ? "" : "s"} configured`
              : classDetail.schedulePattern?.trim()
                ? "Legacy text schedule · structured slots not saved"
                : "No weekly template · individual sessions remain independent"
          }
          status={
            workspace.closed ? "Reference" : hasSchedule ? "Saved" : "Not set"
          }
          open={expanded.has("schedule")}
          onToggle={() => toggleSection("schedule")}
        >
          <p className="text-xs leading-relaxed text-ink-muted">
            {hasSessions && !workspace.started && !workspace.closed
              ? "Review changes to the period and weekly pattern before replacing unused sessions. Configuration and the timetable will be updated together."
              : "The weekly template defines recurring day & time slots. Dated calendar sessions are created in the next step via bulk generation or added individually in Sessions."}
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
              No weekly schedule configured.
            </p>
          )}
          {!hasSchedule && classDetail.schedulePattern?.trim() && (
            <p className="text-xs text-ink-muted">
              Review and save structured weekly slots before using bulk
              generation. A text schedule alone cannot generate sessions.
            </p>
          )}
          {workspace.started && !workspace.closed && (
            <p className="text-xs text-ink-muted">
              Teaching has started. The weekly template is locked; add or
              reschedule future sessions individually.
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
                ? "Review and replace timetable"
                : hasSchedule
                  ? "Edit schedule"
                  : "Configure schedule"}
            </Button>
          ) : (
            !workspace.closed &&
            !workspace.started && (
              <p className="text-xs text-ink-muted">
                Set the delivery period first to configure a weekly template.
              </p>
            )
          )}
        </SettingsSection>

        <SettingsSection
          section="sessions"
          title="Dated sessions timetable"
          summary={`${classDetail.nonCancelledSessionsCount} non-cancelled sessions · ${classDetail.completedSessionsCount} completed · ${classDetail.cancelledSessionsCount} cancelled`}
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
                {classDetail.nonCancelledSessionsCount} non-cancelled sessions
                are in the timetable.
              </p>
              <p className="text-xs text-ink-muted">
                Review session instructors, content and dates in Sessions.
                {workspace.started
                  ? " Adjust future sessions individually."
                  : " Use Review and replace timetable to apply a different weekly plan."}
              </p>
              {classDetail.canRebuildSessions &&
                !workspace.closed &&
                !workspace.started && (
                  <p className="text-xs text-ink-muted">
                    Rebuild is available in Sessions before teaching starts,
                    subject to the linked-content impact check.
                  </p>
                )}
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              No non-cancelled sessions yet. Existing cancelled sessions remain
              in history.
            </p>
          )}
          {!hasSessions && !workspace.closed && !workspace.started && (
            <>
              <ul
                className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink-muted"
                aria-label="Generation prerequisites"
              >
                {[
                  { label: "Delivery period", done: hasBasicInfo },
                  { label: "Mentor assigned", done: hasMentor },
                  { label: "Structured weekly slots", done: hasSchedule },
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
                    ? "Complete the missing configuration above before generating sessions."
                    : "Bulk generation is unavailable. Review the class status, active mentor and delivery configuration."}
                </p>
              )}
            </>
          )}
          {workspace.started && !workspace.closed && (
            <p className="flex items-start gap-2 rounded-lg bg-surface-muted p-3 text-xs text-ink-muted">
              <Lock size={13} className="mt-0.5 shrink-0" />
              Bulk generation and rebuild are locked after teaching starts. Add
              or adjust individual sessions instead.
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
                Generate sessions
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={onOpenSessions}>
              {workspace.closed
                ? "View session history"
                : "Open session timetable"}
            </Button>
          </div>
        </SettingsSection>
      </div>

      {/* ── Modals ──────────────────────────────────────────────────────── */}
      {/* Mentor assign modal */}
      <Modal
        open={mentorDialogOpen}
        title={hasMentor ? "Reassign mentor" : "Assign mentor"}
        description={`Choose the mentor responsible for ${classDetail.name}.`}
        onClose={busy ? undefined : () => setMentorDialogOpen(false)}
        footer={
          <>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => setMentorDialogOpen(false)}
            >
              Cancel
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
              {busy ? "Saving…" : "Save assignment"}
            </Button>
          </>
        }
      >
        {mentorError && (
          <p
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {mentorError}
          </p>
        )}
        {mentors.loading && (
          <p role="status" className="mb-3 text-sm text-ink-muted">
            Checking mentor availability…
          </p>
        )}
        {mentors.error && (
          <ErrorState error={mentors.error} onRetry={mentors.reload} />
        )}
        {!mentors.loading && !mentors.error && mentors.data?.length === 0 && (
          <p className="mb-3 text-sm text-ink-muted">
            No active mentors found.
          </p>
        )}
        <Field label="Mentor" required>
          <select
            value={mentorId}
            disabled={mentors.loading || Boolean(mentors.error) || busy}
            onChange={(e) => setMentorId(e.target.value)}
          >
            <option value="">Select a mentor</option>
            {(mentors.data || []).map((mentor) => (
              <option
                key={mentor.id}
                value={mentor.id}
                disabled={!mentor.isAvailable}
              >
                {mentor.fullName || mentor.name} ({mentor.assignedClassesCount}{" "}
                active)
                {!mentor.isAvailable
                  ? ` — ${mentor.unavailableReason || "Schedule conflict"}`
                  : ""}
              </option>
            ))}
          </select>
        </Field>
      </Modal>

      {/* Remove mentor confirm */}
      <ConfirmDialog
        open={removingMentor}
        title="Remove mentor from class?"
        description="The mentor will be unassigned. You can assign another mentor in Settings before generating sessions."
        error={mentorError}
        confirmLabel="Remove mentor"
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
