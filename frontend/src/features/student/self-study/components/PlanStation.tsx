import { ArrowRight, Check, PartyPopper, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import type { DailyPlan, DailyPlanStep } from "../types";

/** The Vietnam calendar day (YYYY-MM-DD) an instant falls on: the day a plan is made for. */
export const vietnamDay = (instant: string) =>
  new Date(instant).toLocaleDateString("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
  });

/**
 * The result screen as a station between two steps of today's plan: how far the student is, one button for the next step, and
 * (when something was missed) a way to look at the mistakes first. When the plan is finished it says so instead.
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

  return (
    <div
      data-plan-station={next ? "next" : "done"}
      className={cn(
        "space-y-3 rounded-2xl border p-4",
        next
          ? "border-sky-200/80 bg-sky-50/50"
          : "border-emerald-200/90 bg-emerald-50/60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wider text-sky-900">
          {t("selfStudy:plan.label")}
        </p>
        <p className="text-xs font-semibold tabular-nums text-ink-muted">
          {t("selfStudy:plan.progress", {
            done: plan.doneCount,
            total: plan.steps.length,
          })}
        </p>
      </div>

      <ol
        aria-label={t("selfStudy:plan.stepsLabel")}
        className="flex flex-wrap gap-1.5"
      >
        {plan.steps.map((step, index) => (
          <li
            key={`${step.skill}-${index}`}
            data-plan-step-done={step.done ? "yes" : "no"}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold",
              step.done
                ? "border-emerald-200 bg-white text-emerald-800"
                : "border-slate-200 bg-white text-ink-muted",
            )}
          >
            {step.done && <Check size={11} strokeWidth={3} aria-hidden />}
            {t(`selfStudy:skills.${step.skill}`)}
            <span className="sr-only">
              {step.done
                ? t("selfStudy:plan.stepDone")
                : t("selfStudy:plan.stepTodo")}
            </span>
          </li>
        ))}
      </ol>

      {next ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            icon={ArrowRight}
            isLoading={isStarting}
            onClick={() => onStartStep(next)}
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
            >
              {t("selfStudy:plan.station.mistakesFirst", { count: mistakes })}
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex items-start gap-2.5">
            <PartyPopper
              size={20}
              className="mt-0.5 shrink-0 text-emerald-700"
              aria-hidden
            />
            <div className="space-y-0.5">
              <h3 className="text-base font-extrabold text-emerald-900">
                {t("selfStudy:plan.station.allDoneTitle")}
              </h3>
              <p className="text-sm text-ink-muted">
                {t("selfStudy:plan.station.allDoneBody")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button icon={ArrowRight} onClick={onBackToHub}>
              {t("selfStudy:plan.station.backToHub")}
            </Button>
            {mistakes > 0 && (
              <Button
                variant="outline"
                icon={XCircle}
                disabled={isStarting}
                onClick={onShowMistakes}
              >
                {t("selfStudy:plan.station.mistakesFirst", { count: mistakes })}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
