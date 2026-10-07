import {
  BarChart3,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Users,
  UserRound,
  ArrowRight,
} from "lucide-react";
import UpcomingSessions from "@/features/coordinator/components/UpcomingSessions";
import { ScheduleSummary } from "@/features/coordinator/components/ClassDirectoryCells";
import type { ClassDetail } from "@/features/coordinator/types";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";

interface ClassOverviewTabProps {
  classDetail: ClassDetail;
  onAssignMentor: () => void;
  onConfigureSchedule: () => void;
  onGenerateSessions: () => void;
  onEditClass: () => void;
  onSwitchToSetup: () => void;
  onSwitchToSessions: () => void;
}

// ─── Readiness checklist (compact horizontal strip) ─────────────────────────
function ReadinessStrip({
  classDetail,
  onAssignMentor,
  onConfigureSchedule,
  onGenerateSessions,
  onSwitchToSetup,
}: {
  classDetail: ClassDetail;
  onAssignMentor: () => void;
  onConfigureSchedule: () => void;
  onGenerateSessions: () => void;
  onSwitchToSetup: () => void;
}) {
  const operational =
    classDetail.courseStatus === "Active" &&
    classDetail.programStatus !== "Completed" &&
    classDetail.programStatus !== "Archived" &&
    (classDetail.status === "Upcoming" || classDetail.status === "InProgress");
  const hasMentor = Boolean(classDetail.mentor);
  const hasSchedule = Boolean(classDetail.scheduleSlots?.length);
  const hasBasicInfo = Boolean(classDetail.startDate && classDetail.endDate);
  const hasSessions = classDetail.nonCancelledSessionsCount > 0;

  const steps = [
    {
      num: 1,
      label: "Basic info",
      done: hasBasicInfo,
      value: hasBasicInfo
        ? `${formatDate(classDetail.startDate!, "DD MMM")} – ${formatDate(classDetail.endDate!, "DD MMM YYYY")}`
        : null,
      action: operational && !hasBasicInfo ? onSwitchToSetup : null,
      actionLabel: "Set delivery period",
    },
    {
      num: 2,
      label: "Mentor",
      done: hasMentor,
      value: hasMentor ? classDetail.mentor!.fullName : null,
      action:
        classDetail.canReassignMentor && !hasMentor ? onAssignMentor : null,
      actionLabel: "Assign",
    },
    {
      num: 3,
      label: "Schedule",
      done: hasSchedule,
      value: hasSchedule ? "Configured" : null,
      action: operational && !hasSchedule ? onConfigureSchedule : null,
      actionLabel: "Configure",
    },
    {
      num: 4,
      label: "Sessions",
      done: hasSessions,
      value: hasSessions
        ? `${classDetail.nonCancelledSessionsCount} non-cancelled sessions`
        : null,
      action:
        classDetail.canGenerateSessions && !hasSessions
          ? onGenerateSessions
          : null,
      actionLabel: "Generate",
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  if (!operational && allDone) return null;

  return (
    <div
      className={cn(
        "rounded-2xl border p-4",
        allDone
          ? "border-emerald-200 bg-emerald-50/40"
          : "border-amber-200 bg-amber-50/30",
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <CheckCircle2
            size={15}
            className={allDone ? "text-emerald-600" : "text-amber-500"}
          />
          <span className="text-[13px] font-bold text-ink-dark">
            Delivery readiness
          </span>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-bold",
              allDone
                ? "bg-emerald-100 text-emerald-700"
                : "bg-amber-100 text-amber-700",
            )}
          >
            {doneCount}/{steps.length}
          </span>
        </div>
        {!allDone && (
          <button
            type="button"
            onClick={onSwitchToSetup}
            className="flex items-center gap-1 text-[12px] font-semibold text-brand-600 hover:underline"
          >
            Go to Setup <ArrowRight size={12} />
          </button>
        )}
      </div>
      <div className="flex gap-2">
        {steps.map((step, i) => (
          <div
            key={step.num}
            className="flex items-center gap-2 flex-1 min-w-0"
          >
            <div
              className={cn(
                "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold",
                step.done
                  ? "bg-emerald-500 text-white"
                  : "bg-white border border-line text-ink-muted",
              )}
            >
              {step.done ? (
                <CheckCircle2 size={12} strokeWidth={2.5} />
              ) : (
                step.num
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-semibold text-ink-dark">
                {step.label}
              </div>
              {step.value ? (
                <div className="truncate text-[10px] text-emerald-700">
                  {step.value}
                </div>
              ) : step.action ? (
                <button
                  type="button"
                  onClick={step.action}
                  className="text-[10px] font-bold text-brand-600 hover:underline"
                >
                  {step.actionLabel} →
                </button>
              ) : (
                <div className="text-[10px] text-ink-subtle italic">
                  Not set
                </div>
              )}
            </div>
            {i < steps.length - 1 && (
              <ChevronRight size={12} className="shrink-0 text-ink-subtle/50" />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Class snapshot sidebar card ─────────────────────────────────────────────
function ClassSnapshotCard({
  classDetail,
  onAssignMentor,
  onConfigureSchedule,
  onSwitchToSetup,
  onSwitchToSessions,
}: {
  classDetail: ClassDetail;
  onAssignMentor: () => void;
  onConfigureSchedule: () => void;
  onSwitchToSetup: () => void;
  onSwitchToSessions: () => void;
}) {
  const hasMentor = Boolean(classDetail.mentor);
  const hasSchedule = Boolean(
    classDetail.schedulePattern?.trim() || classDetail.scheduleSlots?.length,
  );
  const enrollmentPct =
    classDetail.capacity > 0
      ? Math.round(
          (classDetail.activeEnrollmentsCount / classDetail.capacity) * 100,
        )
      : 0;

  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-[13px] font-bold uppercase tracking-wider text-ink-subtle">
        Class snapshot
      </h3>
      <div className="divide-y divide-line">
        {/* Enrollment */}
        <div className="pb-4">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
              <Users size={13} className="text-brand-500" /> Enrollment
            </span>
            <span className="text-[13px] font-bold text-brand-950">
              {classDetail.activeEnrollmentsCount}/{classDetail.capacity}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-brand-500 transition-all"
              style={{ width: `${enrollmentPct}%` }}
            />
          </div>
          <div className="mt-1 text-right text-[10px] text-ink-subtle">
            {enrollmentPct}% capacity
          </div>
        </div>

        {/* Mentor */}
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
            <UserRound size={13} className="text-brand-500" /> Mentor
          </span>
          {hasMentor ? (
            <span className="max-w-[150px] truncate text-[13px] font-semibold text-brand-950">
              {classDetail.mentor!.fullName}
            </span>
          ) : (
            <button
              type="button"
              onClick={onAssignMentor}
              disabled={!classDetail.canReassignMentor}
              className="text-[12px] font-semibold text-amber-700 hover:underline"
            >
              Assign →
            </button>
          )}
        </div>

        {/* Delivery period */}
        <div className="flex items-center justify-between gap-3 py-3">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted shrink-0">
            <CalendarClock size={13} className="text-brand-500" /> Period
          </span>
          {classDetail.startDate ? (
            <span className="text-right text-[12px] text-brand-950 font-medium">
              {formatDate(classDetail.startDate, "DD MMM YYYY")}
              {classDetail.endDate
                ? ` – ${formatDate(classDetail.endDate, "DD MMM YYYY")}`
                : ""}
            </span>
          ) : (
            <button
              type="button"
              onClick={onSwitchToSetup}
              className="text-[12px] font-semibold text-amber-700 hover:underline"
            >
              Set delivery period →
            </button>
          )}
        </div>

        {/* Weekly schedule */}
        <div className="flex items-start justify-between gap-3 py-3">
          <span className="flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
            <CalendarDays size={13} className="text-brand-500" /> Schedule
          </span>
          {hasSchedule ? (
            <div className="min-w-0 text-right">
              <ScheduleSummary
                pattern={classDetail.schedulePattern}
                slots={classDetail.scheduleSlots}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={onConfigureSchedule}
              className="shrink-0 text-[12px] font-semibold text-amber-700 hover:underline"
            >
              Configure →
            </button>
          )}
        </div>

        {/* Sessions */}
        <div className="flex items-center justify-between gap-3 pt-3">
          <span className="flex items-center gap-1.5 text-[12px] font-semibold text-ink-muted">
            <BarChart3 size={13} className="text-brand-500" /> Sessions
          </span>
          {classDetail.sessionsCount > 0 ? (
            <button
              type="button"
              onClick={onSwitchToSessions}
              className="text-[12px] font-semibold text-brand-600 hover:underline"
            >
              {classDetail.completedSessionsCount} done ·{" "}
              {classDetail.upcomingSessionsCount} upcoming →
            </button>
          ) : (
            <span className="text-[12px] text-ink-subtle italic">None yet</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main ────────────────────────────────────────────────────────────────────
export default function ClassOverviewTab({
  classDetail,
  onAssignMentor,
  onConfigureSchedule,
  onGenerateSessions,
  onEditClass: _onEditClass,
  onSwitchToSetup,
  onSwitchToSessions,
}: ClassOverviewTabProps) {
  const operational =
    classDetail.courseStatus === "Active" &&
    classDetail.programStatus !== "Completed" &&
    classDetail.programStatus !== "Archived" &&
    (classDetail.status === "Upcoming" || classDetail.status === "InProgress");

  return (
    <div className="grid grid-cols-[1fr_300px] gap-5 p-6">
      {/* ── Left column ── */}
      <div className="flex flex-col gap-5 min-w-0">
        {/* Readiness strip — only when operational or incomplete */}
        {operational && (
          <ReadinessStrip
            classDetail={classDetail}
            onAssignMentor={onAssignMentor}
            onConfigureSchedule={onConfigureSchedule}
            onGenerateSessions={onGenerateSessions}
            onSwitchToSetup={onSwitchToSetup}
          />
        )}

        {/* Upcoming sessions */}
        <div className="rounded-2xl border border-line bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-[14px] font-bold text-brand-950">
              <CalendarClock
                size={16}
                className="text-brand-600"
                strokeWidth={1.5}
              />
              Upcoming sessions
            </h3>
            {classDetail.sessionsCount > 0 && (
              <button
                type="button"
                onClick={onSwitchToSessions}
                className="flex items-center gap-1 text-[12px] font-semibold text-brand-600 hover:underline"
              >
                View all {classDetail.sessionsCount} <ArrowRight size={12} />
              </button>
            )}
          </div>

          {classDetail.sessionsCount === 0 ? (
            <div className="rounded-xl border border-dashed border-line bg-surface-muted/40 p-6 text-center">
              <CalendarClock
                size={22}
                className="mx-auto mb-2 text-ink-muted/50"
                strokeWidth={1}
              />
              <div className="text-[13px] font-semibold text-ink-dark">
                No sessions yet
              </div>
              <div className="mt-1 text-[12px] text-ink-muted">
                {classDetail.hasDeliveryStarted
                  ? "Delivery has started. Add or edit individual sessions in Sessions."
                  : !Boolean(classDetail.mentor)
                    ? "Assign a mentor first, then generate sessions."
                    : !Boolean(classDetail.startDate && classDetail.endDate)
                      ? "Set the delivery period in Setup, then generate sessions."
                      : !Boolean(classDetail.scheduleSlots?.length)
                        ? "Configure a weekly schedule, then generate sessions."
                        : "Ready to generate sessions."}
              </div>
              {classDetail.canGenerateSessions &&
                Boolean(classDetail.mentor) &&
                Boolean(
                  classDetail.startDate &&
                    classDetail.endDate &&
                    classDetail.scheduleSlots?.length,
                ) && (
                  <button
                    type="button"
                    onClick={onGenerateSessions}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-700 transition-colors"
                  >
                    <CalendarDays size={13} /> Generate sessions
                  </button>
                )}
            </div>
          ) : (
            <UpcomingSessions
              sessions={classDetail.upcomingSessions}
              limit={4}
            />
          )}
        </div>
      </div>

      {/* ── Right column: snapshot ── */}
      <div className="flex flex-col gap-5">
        <ClassSnapshotCard
          classDetail={classDetail}
          onAssignMentor={onAssignMentor}
          onConfigureSchedule={onConfigureSchedule}
          onSwitchToSetup={onSwitchToSetup}
          onSwitchToSessions={onSwitchToSessions}
        />
      </div>
    </div>
  );
}
