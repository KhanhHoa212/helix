import { ArrowRight, Check, PartyPopper, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { routeOrder } from "../planRoute";
import type { DailyPlan, DailyPlanStep } from "../types";

/** The Vietnam calendar day (YYYY-MM-DD) an instant falls on: the day a plan is made for. */
export const vietnamDay = (instant: string) =>
  new Date(instant).toLocaleDateString("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  });

/**
 * Clean flat Daily Plan station shown in the right rail of the result screen:
 * crisp step list, one dominant primary button for the next step, and a quiet
 * shortcut to jump to missed questions when applicable.
 */
export function PlanStation({
  plan,
  mistakes,
  isStarting,
  onStartStep,
  onShowMistakes,
  onBackToHub,
}: {
  plan: DailyPlan;
  mistakes: number;
  isStarting: boolean;
  onStartStep: (step: DailyPlanStep) => void;
  onShowMistakes: () => void;
  onBackToHub: () => void;
}) {
  const { t } = useTranslation();
  const next =
    plan.nextStepIndex === null ? null : plan.steps[plan.nextStepIndex];
  // As walked today: the steps done first, then the open ones in the suggested order.
  const route = routeOrder(plan.steps);

  return (
    <section
      data-plan-station={next ? "next" : "done"}
      aria-label={t("selfStudy:plan.label")}
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-ink-subtle">
          {t("selfStudy:plan.label")}
        </p>
        <p className="text-xs font-medium tabular-nums text-ink-muted">
          {t("selfStudy:plan.progress", {
            done: plan.doneCount,
            total: plan.steps.length,
          })}
        </p>
      </div>

      <div className="space-y-4 p-4">
        <ol
          aria-label={t("selfStudy:plan.stepsLabel")}
          className="divide-y divide-line rounded-xl border border-line bg-surface-muted/40"
        >
          {route.map(({ item: step, planIndex: index, position }) => {
            const isNext = index === plan.nextStepIndex;
            return (
              <li
                key={`${step.skill}-${index}`}
                data-plan-step-done={step.done ? "yes" : "no"}
                className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold tabular-nums",
                      step.done
                        ? "bg-emerald-500/15 text-emerald-700"
                        : isNext
                          ? "bg-brand-600/12 text-brand-600"
                          : "bg-surface text-ink-subtle",
                    )}
                  >
                    {step.done ? <Check size={11} strokeWidth={3} /> : position}
                  </span>
                  <span
                    className={cn(
                      "truncate",
                      step.done
                        ? "font-medium text-ink-muted line-through"
                        : isNext
                          ? "font-bold text-ink"
                          : "font-medium text-ink-muted",
                    )}
                  >
                    {t(`selfStudy:skills.${step.skill}`)}
                  </span>
                </span>
                <span className="sr-only">
                  {step.done
                    ? t("selfStudy:plan.stepDone")
                    : t("selfStudy:plan.stepTodo")}
                </span>
              </li>
            );
          })}
        </ol>

        {next ? (
          <div className="space-y-2">
            <Button
              icon={ArrowRight}
              isLoading={isStarting}
              onClick={() => onStartStep(next)}
              className="w-full justify-center rounded-xl"
            >
              {t("selfStudy:plan.station.next", {
                skill: t(`selfStudy:skills.${next.skill}`),
              })}
            </Button>
            {mistakes > 0 && (
              <Button
                variant="outline"
                icon={XCircle}
                disabled={isStarting}
                onClick={onShowMistakes}
                className="w-full justify-center rounded-xl"
              >
                {t("selfStudy:plan.station.mistakesFirst", { count: mistakes })}
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <PartyPopper
                size={18}
                className="mt-0.5 shrink-0 text-emerald-600"
                aria-hidden
              />
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-ink">
                  {t("selfStudy:plan.station.allDoneTitle")}
                </h3>
                <p className="text-xs leading-relaxed text-ink-muted">
                  {t("selfStudy:plan.station.allDoneBody")}
                </p>
              </div>
            </div>
            <div className="space-y-2">
              <Button
                icon={ArrowRight}
                onClick={onBackToHub}
                className="w-full justify-center rounded-xl"
              >
                {t("selfStudy:plan.station.backToHub")}
              </Button>
              {mistakes > 0 && (
                <Button
                  variant="outline"
                  icon={XCircle}
                  disabled={isStarting}
                  onClick={onShowMistakes}
                  className="w-full justify-center rounded-xl"
                >
                  {t("selfStudy:plan.station.mistakesFirst", {
                    count: mistakes,
                  })}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
