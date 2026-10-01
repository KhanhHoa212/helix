import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Circle,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui";
import type { ClassDetail } from "@/features/coordinator/types";

interface ClassReadinessPanelProps {
  classDetail: ClassDetail;
  onAssignMentor: () => void;
  onConfigureSchedule: () => void;
  onGenerateSessions: () => void;
}

export default function ClassReadinessPanel({
  classDetail,
  onAssignMentor,
  onConfigureSchedule,
  onGenerateSessions,
}: ClassReadinessPanelProps) {
  const operational =
    classDetail.status === "Upcoming" || classDetail.status === "InProgress";
  const hasMentor = Boolean(classDetail.mentor);
  const hasSchedule = Boolean(
    classDetail.schedulePattern?.trim() || classDetail.scheduleSlots?.length,
  );
  const hasSessions = classDetail.nonCancelledSessionsCount > 0;
  const completedSteps = [hasMentor, hasSchedule, hasSessions].filter(
    Boolean,
  ).length;
  const nextAction = !hasMentor
    ? {
        label: "Assign mentor",
        description: "A mentor is required before sessions can be generated.",
        action: onAssignMentor,
      }
    : !hasSchedule
      ? {
          label: "Configure schedule",
          description: "Set the recurring weekly schedule for this class.",
          action: onConfigureSchedule,
        }
      : !hasSessions
        ? {
            label: "Generate sessions",
            description: "Create dated sessions from the recurring schedule.",
            action: onGenerateSessions,
          }
        : null;

  const steps = [
    {
      label: "Mentor assigned",
      complete: hasMentor,
      icon: UserRound,
      actionLabel: "Assign",
      action: onAssignMentor,
      actionable: true,
    },
    {
      label: "Weekly schedule configured",
      complete: hasSchedule,
      icon: CalendarDays,
      actionLabel: "Configure",
      action: onConfigureSchedule,
      actionable: true,
    },
    {
      label: "Sessions generated",
      complete: hasSessions,
      icon: Circle,
      actionLabel: "Generate",
      action: onGenerateSessions,
      actionable: hasMentor && hasSchedule,
    },
  ];

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            {operational && completedSteps < steps.length ? (
              <AlertCircle
                className="text-amber-600"
                size={20}
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="text-emerald-600"
                size={20}
                aria-hidden="true"
              />
            )}
            <strong className="text-base text-ink">
              {operational
                ? `${completedSteps} of ${steps.length} delivery requirements complete`
                : "Delivery setup recorded"}
            </strong>
          </div>
          <p className="mb-0 mt-1.5 text-sm leading-relaxed text-ink-muted">
            {operational
              ? nextAction?.description ||
                "This class has a mentor, recurring schedule, and generated sessions."
              : "Readiness warnings are not applied to completed or archived classes."}
          </p>
        </div>
        {operational && nextAction ? (
          <Button size="sm" onClick={nextAction.action}>
            {nextAction.label}
          </Button>
        ) : null}
      </div>

      <div className="grid divide-y divide-line rounded-md bg-surface-muted px-4 sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-0">
        {steps.map((step) => {
          const Icon = step.complete ? CheckCircle2 : step.icon;
          return (
            <div
              className="flex min-w-0 items-center justify-between gap-3 py-3 sm:px-4"
              key={step.label}
            >
              <span className="flex min-w-0 items-center gap-2.5">
                <Icon
                  className={
                    step.complete
                      ? "shrink-0 text-emerald-600"
                      : operational
                        ? "shrink-0 text-amber-600"
                        : "shrink-0 text-ink-subtle"
                  }
                  size={17}
                  aria-hidden="true"
                />
                <span
                  className={
                    step.complete
                      ? "truncate text-sm font-semibold text-ink"
                      : "truncate text-sm text-ink-muted"
                  }
                >
                  {step.label}
                </span>
              </span>
              {operational && !step.complete && step.actionable ? (
                <button
                  className="shrink-0 border-0 bg-transparent p-0 text-xs font-bold text-brand-700 hover:underline"
                  type="button"
                  onClick={step.action}
                >
                  {step.actionLabel}
                </button>
              ) : operational && !step.complete ? (
                <span className="shrink-0 text-xs text-ink-subtle">
                  Pending
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
