import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { useDailyPlan, useSetDailyGoal } from "../hooks/useDailyPlan";
import { DAILY_GOALS } from "../types";

/**
 * 5, 10 or 15 minutes a day. Shows nothing while the server keeps no plan, so a screen can place it without checking first.
 * `compact` drops the label for a spot that already has a heading.
 */
export function DailyGoalPicker({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { plan } = useDailyPlan();
  const setGoal = useSetDailyGoal();
  if (!plan) return null;

  return (
    <div
      data-daily-goal
      className={cn("flex flex-wrap items-center gap-2.5", className)}
    >
      {!compact && (
        <p className="text-xs font-bold text-ink-muted">
          {t("selfStudy:plan.goalLabel")}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label={t("selfStudy:plan.goalLabel")}
        className="inline-flex gap-1 rounded-xl border border-slate-200/80 bg-slate-50/90 p-1"
      >
        {DAILY_GOALS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={plan.goalMinutes === minutes}
            aria-label={t("selfStudy:plan.goalOptionLabel", { count: minutes })}
            data-daily-goal-option={minutes}
            disabled={setGoal.isPending}
            onClick={() => {
              if (plan.goalMinutes !== minutes) setGoal.mutate(minutes);
            }}
            className={cn(
              "min-h-8 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1 text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default",
              plan.goalMinutes === minutes
                ? "bg-brand-600 text-white shadow-sm"
                : "text-ink-muted hover:bg-white hover:text-brand-700",
            )}
          >
            {t("selfStudy:plan.goalOption", { count: minutes })}
          </button>
        ))}
      </div>
    </div>
  );
}
