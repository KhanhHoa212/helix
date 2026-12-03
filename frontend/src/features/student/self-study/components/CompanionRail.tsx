import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Check,
  Flame,
  Lightbulb,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { Badge } from "@/components/ui";
import {
  DolphinMascot,
  type PhinMood,
} from "@/components/common/DolphinMascot";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { aiPracticeApi } from "@/features/student/ai-practice/api/aiPracticeApi";
import { levelProgressText } from "../types";
import type { SelfStudyOutcome, SelfStudySkillState } from "../types";
import { PRACTICE_CARD, SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export interface CompanionHomeSummary {
  skills: SelfStudySkillState[];
  completedSessions: number | null;
  recentAccuracy: number | null;
  historyLoading?: boolean;
}

export interface CompanionResultSummary {
  accuracyPercent: number;
  scoredCount: number | null;
  mistakesCount: number;
  levelProgress?: SelfStudyOutcome["level"];
}

interface CompanionRailProps {
  mood: PhinMood;
  message: string;
  tip: string;
  /** Left out where nothing is being answered. With `scored`, the first figure is the scored questions instead of the score. */
  progress?: {
    correct: number;
    answered: number;
    total: number;
    scored?: number;
    /** Nothing in this set counts: every question is review, because nothing new was left at `level`. */
    reviewOnly?: boolean;
    level?: string;
  };
  /** Shown on the home screen alongside Phin: weekly study rhythm, totals, and practice levels. */
  homeSummary?: CompanionHomeSummary;
  /** Shown on the result screen alongside Phin: set metrics and practice level progress. */
  resultSummary?: CompanionResultSummary;
  /** `rail` stacks Phin in a sidebar column; `compact` renders a sleek horizontal strip for wide split workspaces. */
  variant?: "rail" | "compact";
  className?: string;
}

/** The column beside the practice screens: Phin with the study streak, how this set is going, and a tip. */
export function CompanionRail({
  mood,
  message,
  tip,
  progress,
  homeSummary,
  resultSummary,
  variant = "rail",
  className,
}: CompanionRailProps) {
  const { t } = useTranslation();
  // Only for the streak and weekly rhythm: the panel works without it, so a failed load shows neither badge nor fake days.
  const context = useQuery({
    queryKey: ["ai-practice", "context"],
    queryFn: () => aiPracticeApi.getContextSummary(),
  });
  const streak = context.data?.streakDays ?? 0;
  const weeklyDays = Array.isArray(context.data?.weeklyActiveDays)
    ? context.data.weeklyActiveDays
    : null;
  const activeDays = weeklyDays ? new Set(weeklyDays) : null;
  const today = (new Date().getDay() + 6) % 7;

  if (variant === "compact") {
    const accuracy =
      progress && progress.answered > 0
        ? Math.round((progress.correct / progress.answered) * 100)
        : 0;
    return (
      <aside
        aria-label={t("studentHome:practice.companionTitle")}
        className={cn(
          PRACTICE_CARD,
          "flex min-w-0 flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="shrink-0">
            <DolphinMascot size={42} mood={mood} swim pop />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-900">
                <Sparkles size={10} className="text-amber-500" aria-hidden />
                {t("studentHome:practice.companionTitle")}
              </span>
              {streak > 0 && (
                <span
                  title={t("selfStudy:companion.streakLabel", {
                    count: streak,
                  })}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-700"
                >
                  <Flame size={11} className="text-amber-600" aria-hidden />
                  {t("selfStudy:companion.streak", { count: streak })}
                </span>
              )}
            </div>
            <p className="text-xs font-semibold leading-snug text-slate-700 sm:text-sm">
              {message}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 lg:shrink-0 lg:flex-nowrap lg:border-l lg:border-slate-100 lg:pl-4">
          {progress && (
            <dl className="flex shrink-0 items-center gap-2">
              <div className="flex items-baseline gap-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-1.5">
                <dt className="text-[11px] text-slate-500">
                  {progress.scored === undefined
                    ? t("studentHome:practice.sessionScore")
                    : t("selfStudy:companion.scored")}
                </dt>
                <dd className="text-sm font-extrabold tabular-nums text-slate-900">
                  {progress.scored === undefined
                    ? `${progress.correct} / ${progress.total}`
                    : progress.scored}
                </dd>
              </div>
              <div className="flex items-baseline gap-1.5 rounded-xl border border-slate-100 bg-slate-50 px-3 py-1.5">
                <dt className="text-[11px] text-slate-500">
                  {t("studentHome:practice.sessionAccuracy")}
                </dt>
                <dd className="text-sm font-extrabold tabular-nums text-emerald-600">
                  {accuracy}%
                </dd>
              </div>
            </dl>
          )}

          <div className="flex min-w-0 items-start gap-2 rounded-xl border border-sky-100 bg-sky-50/50 px-3 py-1.5 lg:max-w-[360px]">
            <Lightbulb
              size={14}
              className="mt-0.5 shrink-0 text-amber-500"
              aria-hidden
            />
            <p className="text-xs leading-snug text-slate-600">{tip}</p>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={t("studentHome:practice.companionTitle")}
      className={cn("min-w-0", className)}
    >
      <div className={cn(PRACTICE_CARD, "space-y-4 p-5")}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-900">
            <Sparkles size={11} className="text-amber-500" aria-hidden />
            {t("studentHome:practice.companionTitle")}
          </p>
          {streak > 0 && (
            <span
              title={t("selfStudy:companion.streakLabel", { count: streak })}
              className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700"
            >
              <Flame size={12} className="text-amber-600" aria-hidden />
              {t("selfStudy:companion.streak", { count: streak })}
            </span>
          )}
        </div>

        <div className="flex flex-col items-center py-2 text-center">
          <DolphinMascot size={84} mood={mood} swim pop />
          <div className="relative mt-3 rounded-2xl border border-slate-200/80 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-700 sm:text-sm">
            <span
              aria-hidden
              className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 border-l border-t border-slate-200/80 bg-slate-50"
            />
            <p className="relative font-medium">{message}</p>
          </div>
        </div>
      </div>

      {progress && (
        <div className={cn(PRACTICE_CARD, "space-y-3.5 p-5")}>
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t("studentHome:practice.sessionProgress")}
          </h2>
          <dl className="grid grid-cols-2 gap-2.5">
            {progress.scored === undefined ? (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {t("studentHome:practice.sessionScore")}
                </dt>
                <dd className="text-base font-extrabold text-slate-900">
                  {progress.correct} / {progress.total}
                </dd>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {t("selfStudy:companion.scored")}
                </dt>
                <dd className="text-base font-extrabold tabular-nums text-slate-900">
                  {progress.scored}
                </dd>
              </div>
            )}
            <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
              <dt className="text-[11px] text-slate-500">
                {t("studentHome:practice.sessionAccuracy")}
              </dt>
              <dd className="text-base font-extrabold tabular-nums text-emerald-600">
                {progress.answered > 0
                  ? Math.round((progress.correct / progress.answered) * 100)
                  : 0}
                %
              </dd>
            </div>
          </dl>
          {progress.scored !== undefined &&
            (progress.reviewOnly ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] leading-snug text-amber-800">
                {t("selfStudy:companion.reviewOnlyHint", {
                  level: progress.level ?? "",
                })}
              </p>
            ) : (
              <p className="text-[11px] leading-snug text-slate-500">
                {t("selfStudy:companion.scoredHint", { min: 3 })}
              </p>
            ))}
        </div>
      )}

      {!progress && homeSummary && (
        <div className={cn(PRACTICE_CARD, "space-y-4 p-5")}>
          {activeDays && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Flame size={13} className="text-brand-600" aria-hidden />
                  <span>{t("studentHome:hub.thisWeek")}</span>
                </h2>
                <span className="text-xs font-bold tabular-nums text-ink-muted">
                  {t("studentHome:hub.daysOfSeven", {
                    active: activeDays.size,
                  })}
                </span>
              </div>

              <ol className="grid grid-cols-7 gap-1.5">
                {WEEKDAYS.map((day, idx) => {
                  const done = activeDays.has(idx);
                  const isToday = idx === today;
                  return (
                    <li key={day} className="flex flex-col items-center">
                      <span
                        className={cn(
                          "grid h-7 w-full place-items-center rounded-lg text-[10px] font-bold transition-colors",
                          done
                            ? "bg-brand-600 text-white shadow-2xs"
                            : isToday
                              ? "bg-accent-100 font-extrabold text-accent-800 ring-2 ring-accent-600"
                              : "bg-slate-100 text-ink-subtle",
                        )}
                      >
                        {done ? (
                          <Check size={12} strokeWidth={3} aria-hidden />
                        ) : (
                          t(`studentHome:hub.weekdays.${day}.short`)
                        )}
                        <span className="sr-only">
                          {t(`studentHome:hub.weekdays.${day}.long`)}
                          {done
                            ? `: ${t("studentHome:hub.dayPractised")}`
                            : isToday
                              ? `: ${t("studentHome:hub.dayToday")}`
                              : ""}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          <div
            className={cn(
              "space-y-2.5",
              activeDays && "border-t border-slate-100 pt-3.5",
            )}
          >
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("selfStudy:companion.snapshotTitle")}
            </h2>
            <dl className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {t("selfStudy:companion.sessionsDone")}
                </dt>
                <dd className="text-base font-extrabold tabular-nums text-slate-900">
                  {homeSummary.historyLoading
                    ? "…"
                    : (homeSummary.completedSessions ?? "—")}
                </dd>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {t("selfStudy:companion.recentAccuracy")}
                </dt>
                <dd
                  className={cn(
                    "text-base font-extrabold tabular-nums",
                    !homeSummary.historyLoading &&
                      homeSummary.recentAccuracy !== null
                      ? "text-emerald-600"
                      : "text-ink-muted",
                  )}
                >
                  {homeSummary.historyLoading
                    ? "…"
                    : homeSummary.recentAccuracy !== null
                      ? `${homeSummary.recentAccuracy}%`
                      : "—"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="space-y-2.5 border-t border-slate-100 pt-3.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("selfStudy:companion.levelsTitle")}
            </h2>
            <ul className="space-y-2">
              {homeSummary.skills.map((state) => {
                const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
                return (
                  <li
                    key={state.skill}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-ink">
                      <span className="grid size-6 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                        <Icon size={13} aria-hidden />
                      </span>
                      <span className="truncate">
                        {t(`selfStudy:skills.${state.skill}`)}
                      </span>
                    </span>
                    <Badge tone={state.available ? "info" : "neutral"}>
                      {state.available
                        ? t("selfStudy:practisingLevel", {
                            level: state.practiceLevel,
                          })
                        : t("selfStudy:companion.notEnough")}
                    </Badge>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {!progress && !homeSummary && resultSummary && (
        <div className={cn(PRACTICE_CARD, "space-y-4 p-5")}>
          <div className="space-y-2.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {t("selfStudy:result.summaryTitle")}
            </h2>
            <dl className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {t("studentHome:practice.sessionAccuracy")}
                </dt>
                <dd
                  className={cn(
                    "text-base font-extrabold tabular-nums",
                    resultSummary.accuracyPercent >= 80
                      ? "text-emerald-600"
                      : resultSummary.accuracyPercent >= 50
                        ? "text-brand-700"
                        : "text-amber-600",
                  )}
                >
                  {resultSummary.accuracyPercent}%
                </dd>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                <dt className="text-[11px] text-slate-500">
                  {resultSummary.scoredCount !== null
                    ? t("selfStudy:companion.scored")
                    : t("selfStudy:result.mistakesLabel")}
                </dt>
                <dd className="text-base font-extrabold tabular-nums text-slate-900">
                  {resultSummary.scoredCount !== null
                    ? resultSummary.scoredCount
                    : resultSummary.mistakesCount}
                </dd>
              </div>
            </dl>
          </div>

          {resultSummary.levelProgress && (
            <div className="space-y-2.5 border-t border-slate-100 pt-3.5">
              <h2
                id="self-study-level"
                className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500"
              >
                <TrendingUp size={13} className="text-brand-600" aria-hidden />
                <span>{t("selfStudy:result.levelTitle")}</span>
              </h2>
              {resultSummary.levelProgress.nextLevel && (
                <LevelProgressTrack progress={resultSummary.levelProgress} />
              )}
              <p className="text-xs font-semibold leading-relaxed text-slate-700">
                {levelProgressText(resultSummary.levelProgress, t)}
              </p>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 rounded-[24px] border border-sky-100 bg-gradient-to-br from-white via-sky-50/30 to-indigo-50/20 p-5">
        <p className="flex items-center gap-2 text-xs font-bold text-sky-900">
          <Lightbulb size={14} className="text-amber-500" aria-hidden />
          {t("studentHome:practice.coachTipTitle")}
        </p>
        <p className="text-xs leading-relaxed text-slate-600">{tip}</p>
      </div>
    </aside>
  );
}

function LevelProgressTrack({
  progress,
}: {
  progress: NonNullable<SelfStudyOutcome["level"]>;
}) {
  const ratio =
    progress.answered < progress.window
      ? progress.answered / Math.max(1, progress.window)
      : progress.correct / Math.max(1, progress.neededCorrect);
  const percent = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
      <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
        <span className="rounded-md bg-white px-2 py-0.5 text-slate-700 ring-1 ring-slate-200/80">
          {progress.level}
        </span>
        <div className="flex flex-1 items-center gap-1.5 px-1" aria-hidden>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>
          <ArrowRight size={13} className="shrink-0 text-slate-400" />
        </div>
        <span className="rounded-md bg-brand-50 px-2 py-0.5 text-brand-800 ring-1 ring-brand-200/80">
          {progress.nextLevel}
        </span>
      </div>
    </div>
  );
}
