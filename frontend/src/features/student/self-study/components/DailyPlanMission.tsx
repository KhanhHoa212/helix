import { ArrowRight, Check } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import type { DailyPlan, DailyPlanStep } from "../types";
import { DailyGoalPicker } from "./DailyGoalPicker";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

/**
 * "Today's plan" in the Learning Hub's mission card: how far the student is, the steps, and one button that carries on with the
 * next one (a single tap opens its first question). When every step is done it says so and offers more practice instead.
 * The caller puts it inside the card; the heading carries the card's `today-title` id.
 */
export function DailyPlanMission({
  plan,
  isStarting,
  onStartStep,
  onPracticeMore,
}: {
  plan: DailyPlan;
  isStarting: boolean;
  onStartStep: (step: DailyPlanStep) => void;
  onPracticeMore: () => void;
}) {
  const { t } = useTranslation();
  const next =
    plan.nextStepIndex === null ? null : plan.steps[plan.nextStepIndex];
  const skillName = (step: DailyPlanStep) =>
    t(`selfStudy:skills.${step.skill}`);

  return (
    <div
      data-daily-plan
      data-daily-plan-done={plan.completed ? "yes" : "no"}
      className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 flex-1 space-y-2.5">
        <p className="inline-flex flex-wrap items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-sky-900">
          <span
            className="size-2 animate-pulse rounded-full bg-amber-500"
            aria-hidden
          />
          {t("selfStudy:plan.label")}
          <span className="font-semibold normal-case tracking-normal tabular-nums text-sky-800">
            ·{" "}
            {t("selfStudy:plan.progress", {
              done: plan.doneCount,
              total: plan.steps.length,
            })}
          </span>
        </p>

        <h2
          id="today-title"
          className="text-lg font-extrabold tracking-tight text-[var(--blue-950)] sm:text-xl"
        >
          {next
            ? next.detailTag
              ? t("selfStudy:suggestTitleDetail", {
                  skill: skillName(next),
                  label: next.detailTag,
                })
              : t("selfStudy:suggestTitle", { skill: skillName(next) })
            : t("selfStudy:plan.doneTitle")}
        </h2>
        <p className="max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
          {next
            ? t(`selfStudy:reasons.${next.reason}`, { skill: skillName(next) })
            : t("selfStudy:plan.doneBody")}
        </p>

        <ol
          aria-label={t("selfStudy:plan.stepsLabel")}
          className="flex flex-wrap items-center gap-2"
        >
          {plan.steps.map((step, index) => {
            const Icon = SELF_STUDY_SKILL_ICONS[step.skill];
            const current = index === plan.nextStepIndex;
            return (
              <li
                key={`${step.skill}-${index}`}
                data-plan-step={step.skill}
                data-plan-step-done={step.done ? "yes" : "no"}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold",
                  step.done
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : current
                      ? "border-brand-300 bg-white text-brand-800 ring-2 ring-brand-500/20"
                      : "border-slate-200 bg-white text-ink-muted",
                )}
              >
                {step.done ? (
                  <Check size={12} strokeWidth={3} aria-hidden />
                ) : (
                  <Icon size={12} aria-hidden />
                )}
                {skillName(step)}
                <span className="sr-only">
                  {step.done
                    ? t("selfStudy:plan.stepDone")
                    : t("selfStudy:plan.stepTodo")}
                </span>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flex shrink-0 flex-col items-stretch gap-3 sm:items-end">
        <Button
          variant="primary"
          icon={ArrowRight}
          isLoading={isStarting}
          onClick={() => (next ? onStartStep(next) : onPracticeMore())}
          className="cursor-pointer rounded-xl px-6 py-2.5 text-sm font-bold shadow-sm transition-all hover:shadow-md"
        >
          {!next
            ? t("selfStudy:plan.practiseMore")
            : plan.doneCount > 0
              ? t("selfStudy:plan.continue")
              : t("studentHome:hub.start")}
        </Button>
        <DailyGoalPicker compact />
      </div>
    </div>
  );
}
