import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Mic,
  Tag,
} from "lucide-react";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import {
  isSelfStudySkill,
  type DailyPlan,
  type DailyPlanStep,
} from "../types";
import { SELF_STUDY_SKILL_THEMES } from "../levelProgressVisual";
import { DailyGoalPicker } from "./DailyGoalPicker";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";
import { ProgressRing } from "./ProgressRing";

/**
 * "Today's plan" inside the Learning Hub's Ocean Hero: a circular daily progress ring with Phin,
 * tactile stepping-stone nodes for each step, and a high-contrast primary action button.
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
  const progressPercent =
    plan.steps.length > 0
      ? Math.round((plan.doneCount / plan.steps.length) * 100)
      : 0;
  const headingAccessibleName = next
    ? next.detailTag
      ? t("selfStudy:suggestTitleDetail", {
          skill: skillName(next),
          label: next.detailTag,
        })
      : t("selfStudy:suggestTitle", { skill: skillName(next) })
    : t("selfStudy:plan.doneTitle");

  return (
    <div
      data-daily-plan
      data-daily-plan-done={plan.completed ? "yes" : "no"}
      className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 flex-1 items-start gap-4">
        {/* Daily circular progress ring + Phin companion */}
        <div className="hidden shrink-0 items-center gap-2 self-center sm:flex">
          <ProgressRing
            percent={progressPercent}
            size={84}
            strokeWidth={6}
            trackClassName="stroke-white/20"
            fillClassName={
              plan.completed ? "stroke-emerald-400" : "stroke-amber-400"
            }
            label={t("selfStudy:plan.ringLabel", {
              done: plan.doneCount,
              total: plan.steps.length,
            })}
          >
            <DolphinMascot
              size={58}
              mood={plan.completed || plan.doneCount > 0 ? "excited" : "happy"}
              swim
              pop
            />
          </ProgressRing>
        </div>

        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <p
              className={cn(
                "inline-flex flex-wrap items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider",
                plan.completed
                  ? "border-emerald-300/40 bg-emerald-400/20 text-emerald-100"
                  : "border-white/20 bg-white/10 text-sky-100",
              )}
            >
              {plan.completed ? (
                <CheckCircle2
                  size={12}
                  className="text-emerald-300"
                  aria-hidden
                />
              ) : (
                <span
                  className="size-2 animate-pulse rounded-full bg-amber-400"
                  aria-hidden
                />
              )}
              {t("selfStudy:plan.label")}
              <span className="font-semibold normal-case tracking-normal tabular-nums text-white">
                ·{" "}
                {t("selfStudy:plan.progress", {
                  done: plan.doneCount,
                  total: plan.steps.length,
                })}
              </span>
            </p>

            <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-sky-100">
              <Clock size={11} className="text-amber-300" aria-hidden />
              {t("selfStudy:hub.minutesShort", { count: plan.goalMinutes })}
            </span>
          </div>

          <h2
            id="today-title"
            aria-label={headingAccessibleName}
            className="flex flex-wrap items-center gap-2 text-xl font-extrabold tracking-tight text-white sm:text-2xl"
          >
            <span>
              {next
                ? t("selfStudy:suggestTitle", { skill: skillName(next) })
                : t("selfStudy:plan.doneTitle")}
            </span>
            {next?.detailTag && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-xs font-semibold tracking-normal text-sky-50 backdrop-blur-xs">
                <Tag size={11} className="text-amber-300" aria-hidden />
                <span>{next.detailTag}</span>
              </span>
            )}
          </h2>

          <p className="max-w-2xl text-xs leading-relaxed text-sky-100/90 sm:text-sm">
            {next
              ? t(`selfStudy:reasons.${next.reason}`, {
                  skill: skillName(next),
                })
              : t("selfStudy:plan.doneBody")}
          </p>

          {/* Visual Stepping-Stone Path */}
          <ol
            aria-label={t("selfStudy:plan.stepsLabel")}
            className="flex flex-wrap items-center gap-1.5 pt-1"
          >
            {plan.steps.map((step, index) => {
              const Icon = isSelfStudySkill(step.skill)
                ? SELF_STUDY_SKILL_ICONS[step.skill]
                : step.skill === "Speaking"
                  ? Mic
                  : Headphones;
              const theme = isSelfStudySkill(step.skill)
                ? SELF_STUDY_SKILL_THEMES[step.skill]
                : step.skill === "Speaking"
                  ? {
                      iconBg: "bg-sky-50/90",
                      iconText: "text-sky-600",
                    }
                  : {
                      iconBg: "bg-teal-50/90",
                      iconText: "text-teal-600",
                    };
              const current = index === plan.nextStepIndex;
              const nodeContent = (
                <>
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-full text-[11px] font-extrabold tabular-nums transition-transform",
                      step.done
                        ? "bg-emerald-400 text-[#06233d]"
                        : current
                          ? cn(theme.iconBg, theme.iconText)
                          : "bg-white/15 text-sky-100",
                    )}
                    aria-hidden
                  >
                    {step.done ? (
                      <Check size={13} strokeWidth={3} />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <Icon
                    size={13}
                    className={cn(
                      step.done
                        ? "text-emerald-200"
                        : current
                          ? theme.iconText
                          : "text-sky-200/80",
                    )}
                    aria-hidden
                  />
                  <span>{skillName(step)}</span>
                  <span className="sr-only">
                    {step.done
                      ? t("selfStudy:plan.stepDone")
                      : t("selfStudy:plan.stepTodo")}
                  </span>
                </>
              );

              return (
                <li
                  key={`${step.skill}-${index}`}
                  data-plan-step={step.skill}
                  data-plan-step-done={step.done ? "yes" : "no"}
                  className="inline-flex items-center gap-1.5"
                >
                  {index > 0 && (
                    <span
                      aria-hidden
                      className={cn(
                        "h-0.5 w-4 rounded-full",
                        step.done || current
                          ? "bg-emerald-300/80"
                          : "bg-white/25",
                      )}
                    />
                  )}
                  {current ? (
                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() => onStartStep(step)}
                      className="ocean-hero-pill inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-extrabold shadow-[0_6px_18px_rgba(4,24,43,0.28)] ring-2 ring-amber-300/80 transition-all hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-70"
                    >
                      {nodeContent}
                    </button>
                  ) : (
                    <span
                      className={cn(
                        "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold",
                        step.done
                          ? "border-emerald-300/40 bg-emerald-400/20 text-emerald-50"
                          : "border-white/20 bg-white/10 text-sky-100/80",
                      )}
                    >
                      {nodeContent}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-stretch gap-3 sm:items-end">
        <button
          type="button"
          disabled={isStarting}
          onClick={() => (next ? onStartStep(next) : onPracticeMore())}
          className="ocean-hero-cta inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl border-b-[3px] px-6 py-2.5 text-sm font-extrabold shadow-[0_8px_22px_rgba(4,24,43,0.28)] transition-all hover:-translate-y-0.5 active:translate-y-[1px] active:border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-70"
        >
          {isStarting ? (
            <Loader2 size={16} className="animate-spin" aria-hidden />
          ) : (
            <ArrowRight size={16} aria-hidden />
          )}
          <span>
            {!next
              ? t("selfStudy:plan.practiseMore")
              : plan.doneCount > 0
                ? t("selfStudy:plan.continue")
                : t("studentHome:hub.start")}
          </span>
        </button>
        <DailyGoalPicker compact tone="ocean" />
      </div>
    </div>
  );
}
