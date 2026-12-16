import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { useDailyPlan, useSetDailyGoal } from "../hooks/useDailyPlan";
import { DAILY_GOALS, type DailyPlan } from "../types";

/**
 * 5, 10 or 15 minutes a day. Shows nothing while the server keeps no plan, so a screen can place it without checking first.
 * `compact` drops the label for a spot that already has a heading. A screen that already holds today's plan (the learning snapshot)
 * passes it as `plan`, and the picker reads nothing itself.
 */
export function DailyGoalPicker({
  compact = false,
  tone = "light",
  className,
  plan: givenPlan,
}: {
  compact?: boolean;
  tone?: "light" | "ocean" | "quiet";
  className?: string;
  plan?: DailyPlan | null;
}) {
  const { t } = useTranslation();
  const { plan: readPlan } = useDailyPlan(givenPlan === undefined);
  const plan = givenPlan === undefined ? readPlan : givenPlan;
  const setGoal = useSetDailyGoal();
  if (!plan) return null;

  const isOcean = tone === "ocean";
  const isQuiet = tone === "quiet";

  return (
    <div
      data-daily-goal
      className={cn("flex flex-wrap items-center gap-2.5", className)}
    >
      {!compact && (
        <p
          className={cn(
            "text-xs font-bold",
            isOcean ? "text-sky-100/90" : "text-ink-muted",
          )}
        >
          {t("selfStudy:plan.goalLabel")}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label={t("selfStudy:plan.goalLabel")}
        className={cn(
          "inline-flex gap-0.5 rounded-lg border p-0.5",
          isOcean
            ? "rounded-xl border-white/20 bg-white/10 p-1 backdrop-blur-xs"
            : "border-line bg-surface-muted",
        )}
      >
        {DAILY_GOALS.map((minutes) => {
          const active = plan.goalMinutes === minutes;
          return (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={t("selfStudy:plan.goalOptionLabel", {
                count: minutes,
              })}
              data-daily-goal-option={minutes}
              disabled={setGoal.isPending}
              onClick={() => {
                if (plan.goalMinutes !== minutes) setGoal.mutate(minutes);
              }}
              className={cn(
                "cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:cursor-default",
                isOcean
                  ? cn(
                      "min-h-8 rounded-lg px-3 font-bold",
                      active
                        ? "ocean-hero-pill shadow-sm focus-visible:ring-white/60"
                        : "text-sky-100/90 hover:bg-white/15 hover:text-white focus-visible:ring-white/60",
                    )
                  : isQuiet
                    ? active
                      ? "bg-surface text-ink shadow-2xs ring-1 ring-line/60 focus-visible:ring-ring"
                      : "text-ink-muted hover:text-ink focus-visible:ring-ring"
                    : cn(
                        "min-h-8 rounded-lg px-3 font-bold",
                        active
                          ? "bg-brand-600 text-white shadow-sm focus-visible:ring-ring"
                          : "text-ink-muted hover:bg-surface hover:text-brand-700 focus-visible:ring-ring",
                      ),
              )}
            >
              {t("selfStudy:plan.goalOption", { count: minutes })}
            </button>
          );
        })}
      </div>
    </div>
  );
}
