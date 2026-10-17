import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  Trash2,
  UserRound,
  XCircle,
} from "lucide-react";
import { Button, Field, Modal } from "@/components/ui";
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
} from "@/features/coordinator/types";
import { useApiResource } from "@/shared/hooks/useApiResource";
import { normalizeApiError } from "@/shared/api/apiError";
import { formatDate } from "@/shared/utils/date";
import type { FeedbackMessage } from "@/shared/types/api";
import { cn } from "@/shared/utils/cn";

interface ClassSetupTabProps {
  classDetail: ClassDetail;
  onFeedback: (msg: FeedbackMessage) => void;
  onSessionsGenerated: (count: number) => void;
  onEditClass: () => void;
  onOpenSessions: () => void;
  initialSection?: string;
}

type StepState = "done" | "current" | "blocked";
type ScheduleDialogMode = "schedule" | "generate";

function StepIndicator({ num, state }: { num: number; state: StepState }) {
  return (
    <div className="flex flex-col items-center">
      <div
        className={cn(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ring-4 ring-white transition-colors",
          state === "done" && "bg-emerald-500 text-white",
          state === "current" && "bg-brand-100 text-brand-700",
          state === "blocked" && "bg-surface-muted text-ink-muted/50",
        )}
      >
        {state === "done" ? (
          <CheckCircle2 size={14} strokeWidth={2.5} />
        ) : state === "blocked" ? (
          <Lock size={12} strokeWidth={2} />
        ) : (
          num
        )}
      </div>
    </div>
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
  const [mentorDialogOpen, setMentorDialogOpen] = useState(
    initialSection === "mentor" && classDetail.canReassignMentor,
  );
  const [removingMentor, setRemovingMentor] = useState(false);
  const [scheduleDialogMode, setScheduleDialogMode] =
    useState<ScheduleDialogMode | null>(() => {
      const operational =
        classDetail.courseStatus === "Active" &&
        classDetail.programStatus !== "Completed" &&
        classDetail.programStatus !== "Archived" &&
        (classDetail.status === "Upcoming" ||
          classDetail.status === "InProgress");
      if (!operational || !classDetail.startDate || !classDetail.endDate)
        return null;
      if (initialSection === "schedule") return "schedule";
      if (
        initialSection === "generate" &&
        classDetail.canGenerateSessions &&
        classDetail.mentor &&
        classDetail.scheduleSlots?.length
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

  const archived =
    classDetail.status === "Archived" ||
    classDetail.courseStatus === "Archived" ||
    classDetail.programStatus === "Completed" ||
    classDetail.programStatus === "Archived";
  const operational =
    !archived &&
    (classDetail.status === "Upcoming" || classDetail.status === "InProgress");

  // ─── Setup state evaluation ───────────────────────────────────────────────
  const hasBasicInfo = Boolean(classDetail.startDate && classDetail.endDate);
  const hasMentor = Boolean(classDetail.mentor);
  const hasSchedule = Boolean(classDetail.scheduleSlots?.length);
  const hasSessions = classDetail.nonCancelledSessionsCount > 0;

  const step1State: StepState = hasBasicInfo ? "done" : "current";
  const step2State: StepState = hasMentor ? "done" : "current";
  const step3State: StepState = hasSchedule
    ? "done"
    : hasBasicInfo
      ? "current"
      : "blocked";
  const step4State: StepState = hasSessions
    ? "done"
    : hasBasicInfo && hasMentor && hasSchedule
      ? "current"
      : "blocked";

  const allReadyForGeneration = classDetail.canGenerateSessions;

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

  const canRemoveMentor =
    classDetail.canReassignMentor &&
    (classDetail.nonCancelledSessionsCount === 0 ||
      classDetail.sessionsCount === 0);

  const disableRemoveReason =
    classDetail.status !== "Upcoming"
      ? "Class delivery has started. Change the mentor of an individual upcoming session instead."
      : !canRemoveMentor
        ? "Cannot remove mentor because sessions have already been generated."
        : undefined;

  const saveMentor = async () => {
    if (
      !classDetail.canReassignMentor ||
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

  const initials = classDetail.mentor?.fullName
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((p) => p[0])
    .join("")
    .toUpperCase();

  return (
    <div ref={sectionRef} className="min-w-0 p-4 pb-20 sm:p-6 sm:pb-20">
      {classDetail.hasDeliveryStarted && operational && (
        <p
          role="status"
          className="mb-4 rounded-xl border border-line bg-white p-4 text-sm text-ink-muted"
        >
          Delivery has started. The class mentor and full session schedule are
          locked. Add, reschedule, cancel, or change the mentor of an individual
          upcoming session in Sessions.
        </p>
      )}
      {!operational && (
        <p className="mb-4 text-sm text-ink-muted">
          This class is {classDetail.status.toLowerCase()}. Setup information is
          retained for reference, not scored as delivery readiness.
        </p>
      )}
      <div className="relative">
        {/* Continuous connector line */}
        <div className="absolute left-[13px] top-4 bottom-4 w-px bg-line" />

        {/* ── Step 1: Basic information ─────────────────────────────────── */}
        <div
          data-setup-section="period"
          className="relative mb-8 flex gap-5 scroll-mt-4"
        >
          <StepIndicator num={1} state={step1State} />
          <div
            className={cn(
              "min-w-0 flex-1 rounded-2xl border bg-white p-4 sm:p-5 transition-colors",
              step1State === "done"
                ? "border-emerald-100 shadow-sm"
                : step1State === "current"
                  ? "border-brand-200 shadow-md ring-1 ring-brand-100"
                  : "border-line",
            )}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-bold text-brand-950">
                Basic information
              </h3>
              {operational && step1State === "current" && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                  Action required
                </span>
              )}
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-x-8 gap-y-4 min-[1200px]:grid-cols-[1.5fr_1fr_1.5fr]">
              {/* Identity */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Class identity
                </div>
                <div className="mt-1.5 text-[14px] font-bold text-brand-950">
                  {classDetail.name}
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">
                  {classDetail.courseName} · {classDetail.programName}
                </div>
              </div>

              {/* Capacity / Status */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Capacity & Status
                </div>
                <div className="mt-1.5 text-[14px] font-semibold text-brand-950">
                  {classDetail.capacity} seats
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">
                  {classDetail.status}
                </div>
              </div>

              {/* Delivery period */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                  Delivery period
                </div>
                {hasBasicInfo ? (
                  <div className="mt-1.5 text-[14px] font-semibold text-brand-950">
                    {formatDate(classDetail.startDate!, "DD MMM YYYY")} –{" "}
                    {formatDate(classDetail.endDate!, "DD MMM YYYY")}
                  </div>
                ) : (
                  <div className="mt-1.5">
                    <span className="text-[13px] italic text-red-600 font-medium">
                      Delivery period not set
                    </span>
                    {!archived && (
                      <div className="mt-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={onEditClass}
                        >
                          Set delivery period
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ── Step 2: Mentor ─────────────────────────────────────────────── */}
        <div
          data-setup-section="mentor"
          className="relative mb-8 flex gap-5 scroll-mt-4"
        >
          <StepIndicator num={2} state={step2State} />
          <div
            className={cn(
              "min-w-0 flex-1 rounded-2xl border bg-white p-4 sm:p-5 transition-colors",
              step2State === "done"
                ? "border-emerald-100 shadow-sm"
                : step2State === "current"
                  ? "border-brand-200 shadow-md ring-1 ring-brand-100"
                  : "border-line bg-surface-muted",
            )}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-bold text-brand-950">Mentor</h3>
              {operational && step2State === "current" && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                  Action required
                </span>
              )}
            </div>
            {hasMentor ? (
              <div className="flex min-w-0 flex-col gap-4 min-[1100px]:flex-row min-[1100px]:items-center min-[1100px]:justify-between">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#e3f3ee] text-[13px] font-extrabold text-[#176b5b]">
                    {initials}
                  </span>
                  <div>
                    <div className="text-[14px] font-bold text-brand-950">
                      {classDetail.mentor!.fullName}
                    </div>
                    <div className="mt-0.5 flex flex-wrap gap-3 text-[12px] text-ink-muted">
                      <a
                        href={`mailto:${classDetail.mentor!.email}`}
                        className="flex min-h-8 min-w-0 items-center gap-1 [overflow-wrap:anywhere] hover:text-brand-700"
                      >
                        <Mail size={12} /> {classDetail.mentor!.email}
                      </a>
                      {classDetail.mentor!.phone && (
                        <a
                          href={`tel:${classDetail.mentor!.phone}`}
                          className="flex min-h-8 min-w-0 items-center gap-1 [overflow-wrap:anywhere] hover:text-brand-700"
                        >
                          <Phone size={12} /> {classDetail.mentor!.phone}
                        </a>
                      )}
                    </div>
                  </div>
                </div>
                {classDetail.canReassignMentor && (
                  <div className="flex shrink-0 items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setMentorId(String(classDetail.mentor!.id));
                        setMentorError(null);
                        setMentorDialogOpen(true);
                      }}
                    >
                      Reassign
                    </Button>
                    <div className="group relative flex">
                      <button
                        type="button"
                        disabled={!canRemoveMentor}
                        onClick={() => {
                          setMentorError(null);
                          setRemovingMentor(true);
                        }}
                        aria-label="Remove mentor"
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-muted disabled:cursor-not-allowed"
                      >
                        <Trash2 size={15} />
                      </button>

                      <div className="pointer-events-none absolute bottom-full right-0 mb-2 w-max max-w-[220px] rounded-md bg-brand-950 px-2.5 py-1.5 text-left text-[11px] leading-relaxed text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100 z-50">
                        {canRemoveMentor
                          ? "Remove mentor"
                          : disableRemoveReason}
                        <div className="absolute -bottom-1 right-3 border-l-4 border-r-4 border-t-4 border-transparent border-t-brand-950" />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 flex-col gap-4 rounded-xl border border-dashed border-line bg-surface-muted px-4 py-4 min-[1100px]:flex-row min-[1100px]:items-center min-[1100px]:justify-between">
                <div>
                  <div className="text-[13px] font-semibold text-ink">
                    No mentor assigned
                  </div>
                  <div className="mt-0.5 text-[12px] text-ink-muted">
                    A mentor is required before sessions can be generated. You
                    can assign one before setting the delivery period.
                  </div>
                </div>
                {classDetail.canReassignMentor && step2State === "current" && (
                  <div className="shrink-0">
                    <Button
                      icon={UserRound}
                      onClick={() => {
                        setMentorId("");
                        setMentorError(null);
                        setMentorDialogOpen(true);
                      }}
                    >
                      Assign mentor
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Step 3: Weekly schedule ─────────────────────────────────────── */}
        <div
          data-setup-section="schedule"
          className="relative mb-8 flex gap-5 scroll-mt-4"
        >
          <StepIndicator num={3} state={step3State} />
          <div
            className={cn(
              "min-w-0 flex-1 rounded-2xl border bg-white p-4 sm:p-5 transition-colors",
              step3State === "done"
                ? "border-emerald-100 shadow-sm"
                : step3State === "current"
                  ? "border-brand-200 shadow-md ring-1 ring-brand-100"
                  : "border-line bg-surface-muted",
            )}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-bold text-brand-950">
                Weekly schedule
              </h3>
              {operational && step3State === "current" && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                  Action required
                </span>
              )}
            </div>
            {hasSchedule ? (
              <div className="rounded-xl bg-surface-muted p-4">
                <ScheduleSummary
                  pattern={classDetail.schedulePattern}
                  slots={classDetail.scheduleSlots}
                />
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-line bg-surface-muted/50 px-5 py-4">
                <div className="text-[13px] font-semibold text-ink">
                  No weekly schedule configured
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">
                  {step3State === "blocked"
                    ? "Complete basic information first."
                    : "Configure a recurring weekly schedule for this class."}
                </div>
              </div>
            )}
            {operational && step3State !== "blocked" && (
              <div className="mt-4">
                <Button
                  variant={hasSchedule ? "secondary" : "primary"}
                  icon={CalendarDays}
                  onClick={() => setScheduleDialogMode("schedule")}
                >
                  {hasSchedule ? "Edit schedule" : "Configure schedule"}
                </Button>
              </div>
            )}
            {!hasSchedule && classDetail.schedulePattern?.trim() && (
              <p className="mt-3 text-xs text-ink-muted">
                A legacy text schedule exists. Review and save structured weekly
                slots before generating sessions.
              </p>
            )}
          </div>
        </div>

        {/* ── Step 4: Generate sessions ─────────────────────────────────── */}
        <div
          data-setup-section="sessions"
          className="relative flex gap-5 scroll-mt-4"
        >
          <StepIndicator num={4} state={step4State} />
          <div
            className={cn(
              "min-w-0 flex-1 rounded-2xl border bg-white p-4 sm:p-5 transition-colors",
              step4State === "done"
                ? "border-emerald-100 shadow-sm"
                : step4State === "current"
                  ? "border-brand-200 shadow-md ring-1 ring-brand-100"
                  : "border-line bg-surface-muted",
            )}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-bold text-brand-950">
                Dated sessions
              </h3>
              {classDetail.canGenerateSessions && step4State === "current" && (
                <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                  Ready to generate
                </span>
              )}
            </div>

            {hasSessions ? (
              <div className="rounded-xl bg-surface-muted p-4">
                <div className="text-[13px] font-semibold text-ink">
                  {classDetail.nonCancelledSessionsCount} non-cancelled sessions
                </div>
                <div className="mt-1 text-[12px] text-ink-muted">
                  {classDetail.completedSessionsCount} completed ·{" "}
                  {classDetail.upcomingSessionsCount} upcoming ·{" "}
                  {classDetail.cancelledSessionsCount} cancelled
                </div>
                {operational && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={onOpenSessions}
                      className="flex min-h-8 items-center gap-1.5 text-[12px] font-semibold text-brand-700 hover:underline"
                    >
                      <CalendarPlus size={13} /> Manage sessions
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex min-w-0 flex-col items-start gap-4 min-[1200px]:flex-row min-[1200px]:gap-8">
                {/* Dependency Checklist */}
                <div className="flex-1 min-w-0">
                  <div className="text-[12px] font-semibold text-ink-muted uppercase tracking-wider mb-3">
                    Prerequisites
                  </div>
                  <ul className="space-y-2.5">
                    <li className="flex items-center gap-2.5 text-[13px]">
                      {hasBasicInfo ? (
                        <CheckCircle2 size={16} className="text-emerald-500" />
                      ) : (
                        <XCircle size={16} className="text-red-500" />
                      )}
                      <span
                        className={
                          hasBasicInfo
                            ? "text-ink font-medium"
                            : "text-red-700 font-semibold"
                        }
                      >
                        Delivery period set
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5 text-[13px]">
                      {hasMentor ? (
                        <CheckCircle2 size={16} className="text-emerald-500" />
                      ) : (
                        <XCircle size={16} className="text-red-500" />
                      )}
                      <span
                        className={
                          hasMentor
                            ? "text-ink font-medium"
                            : "text-red-700 font-semibold"
                        }
                      >
                        Mentor assigned
                      </span>
                    </li>
                    <li className="flex items-center gap-2.5 text-[13px]">
                      {hasSchedule ? (
                        <CheckCircle2 size={16} className="text-emerald-500" />
                      ) : (
                        <XCircle size={16} className="text-red-500" />
                      )}
                      <span
                        className={
                          hasSchedule
                            ? "text-ink font-medium"
                            : "text-red-700 font-semibold"
                        }
                      >
                        Weekly schedule configured
                      </span>
                    </li>
                  </ul>
                </div>

                {/* Action Area */}
                <div className="w-full shrink-0 min-[1200px]:w-[240px] rounded-xl border border-line bg-surface-muted/40 p-5 text-center">
                  {!allReadyForGeneration ? (
                    <>
                      <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-line text-ink-muted/50">
                        <Lock size={16} />
                      </div>
                      <div className="text-[12px] text-ink-muted">
                        {classDetail.hasDeliveryStarted
                          ? "Delivery has started. Manage individual sessions instead."
                          : operational
                            ? "Complete prerequisites before generating sessions."
                            : "Session generation is unavailable for completed or archived classes."}
                      </div>
                      <div className="mt-3">
                        <Button disabled icon={CalendarPlus} className="w-full">
                          Generate sessions
                        </Button>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-600">
                        <CalendarPlus size={18} />
                      </div>
                      <div className="text-[12px] text-ink font-medium">
                        All set! Sessions will be scheduled based on the
                        delivery period and weekly schedule.
                      </div>
                      <div className="mt-3">
                        <Button
                          icon={CalendarPlus}
                          className="w-full"
                          onClick={() => setScheduleDialogMode("generate")}
                        >
                          Generate sessions
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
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
                !classDetail.canReassignMentor ||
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
        description="The mentor will be unassigned. You can assign another mentor in Setup before generating sessions."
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
          startDate={classDetail.startDate}
          endDate={classDetail.endDate}
          scheduleSlots={classDetail.scheduleSlots}
          onClose={() => setScheduleDialogMode(null)}
          onSaveSchedule={handleScheduleSaved}
          onGenerated={handleSessionsGenerated}
        />
      )}
    </div>
  );
}
