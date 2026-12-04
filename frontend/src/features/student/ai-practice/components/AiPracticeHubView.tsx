import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Flame,
  Gamepad2,
  Headphones,
  Lightbulb,
  MessageSquareQuote,
  Mic,
  RotateCcw,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { selfStudyApi } from "../../self-study/api/selfStudyApi";
import type { SelfStudySkill } from "../../self-study/types";
import { HubSelfStudySection } from "../../self-study/components/HubSelfStudySection";
import { DailyPlanMission } from "../../self-study/components/DailyPlanMission";
import { useDailyPlan } from "../../self-study/hooks/useDailyPlan";
import { useStartSelfStudy } from "../../self-study/hooks/useStartSelfStudy";
import { StudentProficiencyCard } from "../../placement/components/StudentProficiencyCard";
import { isLevelConfirmed } from "../../proficiency/proficiencyModel";
import { DolphinMascot } from "@/components/common/DolphinMascot";
import { cn } from "@/shared/utils/cn";
import { formatMistakeTag, isSoundWeakness } from "../utils/formatMistake";
import type { PracticeCategory, StudentAiContextSummary } from "../types";

export interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  /** True once the student's context has loaded. Until then the hub shows a loading or error state, never defaults. */
  hasContext?: boolean;
  /** True when loading the context failed and nothing is being retried. */
  isContextError?: boolean;
  onRetryContext?: () => void;
  onSelectCategory: (category: PracticeCategory) => void;
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** Shared Bento tile surface matching the Student Overview dashboard. */
const TILE_CLASS =
  "rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]";

/** ActionCard redesigned with clean Bento aesthetics, balanced hierarchy, and responsive interaction. */
function ActionCard({
  icon: Icon,
  title,
  description,
  tag,
  accent = "sky",
  className,
  visual,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  tag?: string;
  accent?: "sky" | "amber" | "emerald" | "purple" | "rose";
  className?: string;
  visual?: React.ReactNode;
  onClick: () => void;
}) {
  const accentStyles = {
    sky: "bg-sky-50 text-sky-700 group-hover:bg-sky-100 group-hover:text-sky-800",
    amber:
      "bg-amber-50 text-amber-700 group-hover:bg-amber-100 group-hover:text-amber-800",
    emerald:
      "bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100 group-hover:text-emerald-800",
    purple:
      "bg-purple-50 text-purple-700 group-hover:bg-purple-100 group-hover:text-purple-800",
    rose: "bg-rose-50 text-rose-700 group-hover:bg-rose-100 group-hover:text-rose-800",
  }[accent];

  const borderHover = {
    sky: "hover:border-sky-300 hover:bg-gradient-to-br hover:from-white hover:to-sky-50/30",
    amber:
      "hover:border-amber-300 hover:bg-gradient-to-br hover:from-white hover:to-amber-50/30",
    emerald:
      "hover:border-emerald-300 hover:bg-gradient-to-br hover:from-white hover:to-emerald-50/30",
    purple:
      "hover:border-purple-300 hover:bg-gradient-to-br hover:from-white hover:to-purple-50/30",
    rose: "hover:border-rose-300 hover:bg-gradient-to-br hover:from-white hover:to-rose-50/30",
  }[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        TILE_CLASS,
        "group relative flex w-full cursor-pointer flex-col justify-between p-5 sm:p-6 text-left transition-all duration-200 hover:-translate-y-1 hover:shadow-[0_4px_16px_rgb(8,46,79,0.08),0_16px_36px_rgb(8,46,79,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        borderHover,
        className,
      )}
    >
      <div className="space-y-4 w-full">
        <div className="flex items-center justify-between gap-2">
          <span
            className={cn(
              "grid size-12 place-items-center rounded-2xl transition-all shadow-2xs",
              accentStyles,
            )}
          >
            <Icon size={24} aria-hidden />
          </span>
          {visual ? (
            visual
          ) : tag ? (
            <span className="rounded-full bg-slate-100/90 px-2.5 py-0.5 text-[11px] font-bold text-ink-muted group-hover:bg-white group-hover:text-ink transition-colors shadow-2xs border border-slate-200/60">
              {tag}
            </span>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-[var(--blue-950)] group-hover:text-brand-900 transition-colors">
              {title}
            </h3>
            <span className="inline-flex items-center text-ink-muted group-hover:text-brand-600 group-hover:translate-x-1 transition-all">
              <ArrowRight size={16} aria-hidden />
            </span>
          </div>
          <p className="text-xs leading-relaxed text-ink-muted line-clamp-2">
            {description}
          </p>
        </div>
      </div>
    </button>
  );
}

function Panel({
  icon: Icon,
  title,
  aside,
  children,
}: {
  icon: LucideIcon;
  title: string;
  aside?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn(TILE_CLASS, "space-y-4 p-5")}>
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Icon size={16} className="text-brand-600" aria-hidden />
          <h2 className="text-sm font-bold text-ink">{title}</h2>
        </div>
        {aside && <span className="text-xs text-ink-muted">{aside}</span>}
      </header>
      {children}
    </section>
  );
}

export function AiPracticeHubView({
  context,
  hasContext = false,
  isContextError = false,
  onRetryContext,
  onSelectCategory,
}: AiPracticeHubViewProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Read the unified server-side RecommendationPlanner so Hub, Self-Study and Proficiency Profile agree.
  const recommendationsQuery = useQuery({
    queryKey: ["self-study", "overview"],
    queryFn: () => selfStudyApi.getOverview(),
    // Not held back until the student's context has arrived: the two reads are independent, and waiting would add the whole
    // context request (and its database round trips) in front of this one.
    staleTime: 30000,
    retry: false,
  });

  const selfStudy = useStartSelfStudy();
  // Today's plan: shown in the mission card once the server keeps one and nothing more urgent (a placement test) comes first.
  const { plan } = useDailyPlan();

  // The hub has three mutually-exclusive context states: loading (nothing claimed yet), error (announced politely,
  // practice cards stay usable), and ready (the real student context).
  const contextState: "ready" | "loading" | "error" = hasContext
    ? "ready"
    : isContextError
      ? "error"
      : "loading";
  const ready = contextState === "ready";

  const measuredLevel =
    context.placementLevel ?? context.placementEvidence?.estimatedCefr ?? null;
  // Provisional only until every skill the test measured has a level from Final evidence.
  const levelConfirmed = isLevelConfirmed(
    context.skillLevels,
    context.placementEvidence?.skills.map((skill) => skill.skillCode),
  );

  // Active days this week: 0 = Mon … 6 = Sun
  const activeDays = new Set(context.weeklyActiveDays ?? []);
  const today = (new Date().getDay() + 6) % 7; // 0 = Mon … 6 = Sun

  // One suggestion: prefer the server RecommendationPlanner when available so every page gives the same advice;
  // fall back cleanly to recorded speaking mistakes or a first conversation when the bank overview is unavailable.
  const topMistake = context.activeWeaknesses[0]
    ? formatMistakeTag(context.activeWeaknesses[0])
    : null;
  const textMistake = context.activeWeaknesses.find(
    (weakness) => !isSoundWeakness(weakness),
  );
  const suggested = textMistake ? formatMistakeTag(textMistake) : topMistake;
  const speak = () => onSelectCategory("roleplay");
  const topPlan = recommendationsQuery.data?.items[0] ?? null;
  const selfStudyOverview = recommendationsQuery.data?.sessionsReady
    ? recommendationsQuery.data
    : null;
  const selfStudyReady = selfStudyOverview !== null;
  const suggestedSkill =
    topPlan?.target === "self-study" && topPlan.skill ? topPlan.skill : null;
  const cardSpan = selfStudyReady ? "sm:col-span-4" : "sm:col-span-6";

  const fallbackNextStep = suggested
    ? {
        open: textMistake
          ? () => navigate("/student/self-study?review=1")
          : speak,
        title: t("studentHome:hub.nextStepMistakeTitle"),
        body: t("studentHome:hub.nextStepMistakeBody", { mistake: suggested }),
      }
    : {
        open: speak,
        title: t("studentHome:hub.nextStepFirstTitle"),
        body: t("studentHome:hub.nextStepFirstBody"),
      };

  const showPlan =
    plan !== null && plan.steps.length > 0 && topPlan?.target !== "placement";

  const nextStep = (() => {
    if (!topPlan) return fallbackNextStep;
    if (topPlan.target === "placement") {
      const skillName =
        topPlan.reason === "PracticeCeilingReached" && topPlan.detailTag
          ? t(`selfStudy:skills.${topPlan.detailTag as SelfStudySkill}`, {
              defaultValue: topPlan.detailTag,
            })
          : "";
      return {
        open: () => navigate("/student/proficiency"),
        title:
          topPlan.reason === "PlacementInProgress"
            ? t("selfStudy:placement.inProgressTitle")
            : topPlan.reason === "PracticeCeilingReached"
              ? t("selfStudy:placement.ceilingTitle")
              : t("selfStudy:placement.title"),
        body: t(`selfStudy:reasons.${topPlan.reason}`, { skill: skillName }),
      };
    }
    if (topPlan.skill) {
      const skillLabel = t(`selfStudy:skills.${topPlan.skill}`);
      return {
        // One tap: the set starts and its first question opens. Before the server can keep sessions, the page explains why not.
        open: () =>
          selfStudyReady
            ? selfStudy.start({
                skill: topPlan.skill!,
                detailLabel: topPlan.detailTag,
                reason: topPlan.reason,
              })
            : navigate(`/student/self-study?skill=${topPlan.skill}`),
        title: topPlan.detailTag
          ? t("selfStudy:suggestTitleDetail", {
              skill: skillLabel,
              label: topPlan.detailTag,
            })
          : t("selfStudy:suggestTitle", { skill: skillLabel }),
        body: t(`selfStudy:reasons.${topPlan.reason}`, { skill: skillLabel }),
      };
    }
    return fallbackNextStep;
  })();

  return (
    <div className="h-full overflow-y-auto px-[clamp(22px,3.2vw,52px)] pb-[78px] pt-[32px] max-[1080px]:pt-6 max-md:px-4 max-md:pb-[90px]">
      <div className="mx-auto w-full max-w-[1480px] space-y-6">
        {/* 1. Header: Clean & unboxed title area on canvas */}
        <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-sky-100/80 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-sky-900">
              <Sparkles size={12} className="text-amber-500" aria-hidden />
              <span>{t("studentHome:hub.hubBadge")}</span>
            </div>
            <h1 className="text-[clamp(1.6rem,2.4vw,2.2rem)] font-extrabold leading-[1.12] tracking-tight text-[var(--blue-950)]">
              {t("studentHome:hub.welcomeHub")}
            </h1>
            <p className="max-w-2xl text-xs sm:text-sm leading-relaxed text-ink-muted">
              {t("studentHome:hub.welcomeHubSub")}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-3.5 self-start sm:self-center">
            {contextState === "loading" ? (
              <div
                aria-hidden
                className="h-8 w-28 animate-pulse rounded-full bg-slate-200"
              />
            ) : ready ? (
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-sm font-semibold text-brand-900 shadow-2xs">
                {measuredLevel ? (
                  <>
                    <span>
                      {t("assessments:adaptive.levelLabel", {
                        level: measuredLevel,
                      })}
                    </span>
                    {!levelConfirmed && (
                      <span className="text-xs font-medium text-ink-muted">
                        {t("assessments:adaptive.provisionalShort")}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="font-medium text-ink-muted">
                    {t("studentHome:hub.levelPillUnknown")}
                  </span>
                )}
              </span>
            ) : null}

            <div className="hidden shrink-0 sm:block">
              <DolphinMascot size={66} mood="happy" swim pop />
            </div>
          </div>
        </header>

        {/* 2. Main Workspace Layout */}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <main className="min-w-0 space-y-5 lg:col-span-8">
            {/* Unified Today's Mission & Momentum Card */}
            <section
              data-hub-context={contextState}
              aria-busy={contextState === "loading"}
              {...(contextState === "loading"
                ? { "aria-label": t("studentHome:hub.contextLoading") }
                : { "aria-labelledby": "today-title" })}
              className={cn(
                TILE_CLASS,
                "overflow-hidden bg-gradient-to-br from-white via-sky-50/30 to-amber-50/20 p-5 sm:p-6 transition-all space-y-5",
              )}
            >
              {contextState === "loading" ? (
                <div role="status" className="space-y-3">
                  <span className="sr-only">
                    {t("studentHome:hub.contextLoading")}
                  </span>
                  <div
                    aria-hidden
                    className="h-3 w-28 animate-pulse rounded bg-slate-200"
                  />
                  <div
                    aria-hidden
                    className="h-6 w-2/3 animate-pulse rounded bg-slate-200"
                  />
                  <div
                    aria-hidden
                    className="h-4 w-full max-w-xl animate-pulse rounded bg-slate-200"
                  />
                  <div
                    aria-hidden
                    className="ml-auto h-9 w-28 animate-pulse rounded-xl bg-slate-200"
                  />
                </div>
              ) : contextState === "error" ? (
                <div
                  role="alert"
                  className="flex flex-wrap items-start justify-between gap-4"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <AlertTriangle
                      size={20}
                      className="mt-0.5 shrink-0 text-amber-600"
                      aria-hidden
                    />
                    <div className="space-y-1">
                      <h2
                        id="today-title"
                        className="text-lg font-bold tracking-tight text-ink"
                      >
                        {t("studentHome:hub.contextErrorTitle")}
                      </h2>
                      <p className="max-w-xl text-sm text-ink-muted leading-relaxed">
                        {t("studentHome:hub.contextErrorBody")}
                      </p>
                    </div>
                  </div>
                  {onRetryContext && (
                    <Button
                      variant="outline"
                      icon={RotateCcw}
                      onClick={onRetryContext}
                      className="rounded-xl font-bold cursor-pointer"
                    >
                      {t("common:actions.retry")}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  {/* Upper Mission Area */}
                  {showPlan && plan ? (
                    <DailyPlanMission
                      plan={plan}
                      isStarting={selfStudy.isStarting}
                      onStartStep={(step) =>
                        selfStudy.start({
                          skill: step.skill,
                          detailLabel: step.detailTag,
                          reason: step.reason,
                        })
                      }
                      onPracticeMore={() => navigate("/student/self-study")}
                    />
                  ) : (
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-bold uppercase tracking-wider text-sky-900">
                            <span
                              className="size-2 rounded-full bg-amber-500 animate-pulse"
                              aria-hidden
                            />
                            {t("studentHome:hub.nextStepLabel")}
                          </span>
                        </div>

                        <h2
                          id="today-title"
                          className="text-lg sm:text-xl font-extrabold tracking-tight text-[var(--blue-950)]"
                        >
                          {nextStep.title}
                        </h2>
                        <p className="text-xs sm:text-sm leading-relaxed text-ink-muted max-w-2xl">
                          {nextStep.body}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center justify-end">
                        <Button
                          variant="primary"
                          icon={ArrowRight}
                          isLoading={selfStudy.isStarting}
                          onClick={nextStep.open}
                          className="rounded-xl px-6 py-2.5 font-bold cursor-pointer shadow-sm hover:shadow-md transition-all text-sm"
                        >
                          {t("studentHome:hub.start")}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Integrated Weekly Momentum Strip */}
                  <div className="pt-4 border-t border-[var(--blue-100)] flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-brand-900">
                        <Flame
                          size={14}
                          className="text-brand-600"
                          aria-hidden
                        />
                        <span>{t("studentHome:hub.thisWeek")}</span>
                        <span className="text-ink-muted font-normal">
                          (
                          {t("studentHome:hub.daysOfSeven", {
                            active: activeDays.size,
                          })}
                          )
                        </span>
                      </div>

                      <ol className="flex items-center gap-1.5">
                        {WEEKDAYS.map((day, idx) => {
                          const done = activeDays.has(idx);
                          const isToday = idx === today;
                          return (
                            <li
                              key={idx}
                              className="flex flex-col items-center"
                            >
                              <span
                                className={cn(
                                  "grid size-6 place-items-center rounded-lg text-[10px] font-bold transition-all",
                                  done
                                    ? "bg-brand-600 text-white shadow-2xs"
                                    : isToday
                                      ? "bg-accent-100 text-accent-800 ring-2 ring-accent-600 font-extrabold"
                                      : "bg-slate-100 text-ink-subtle",
                                )}
                              >
                                {done ? (
                                  <Check
                                    size={11}
                                    strokeWidth={3}
                                    aria-hidden
                                  />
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

                    <div className="flex items-center gap-2.5 text-xs">
                      <span className="font-semibold text-ink-muted">
                        {t("studentHome:hub.weeklyTarget", {
                          active: activeDays.size,
                          target: 5,
                        })}
                      </span>
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100 border border-slate-200/50">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-600 to-sky-500 transition-all duration-500"
                          style={{
                            width: `${Math.min(100, Math.round((activeDays.size / 5) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>

            {/* Practice by Skill Bento Grid: 12-Column Balanced Layout */}
            <section aria-labelledby="skills-title" className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2
                  id="skills-title"
                  className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-2"
                >
                  <Sparkles size={14} className="text-brand-600" />
                  <span>{t("studentHome:hub.skillsHeading")}</span>
                </h2>
              </div>

              {/* Written practice: a card per skill that opens the first question in one tap */}
              {selfStudyOverview && (
                <HubSelfStudySection
                  overview={selfStudyOverview}
                  suggestedSkill={suggestedSkill}
                />
              )}

              {/* Bento Grid: two rows of two, or one row of three once written practice has its own section */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                {/* 1. AI Speaking (Row 1 - Left) */}
                <ActionCard
                  icon={Mic}
                  accent="sky"
                  tag={t("studentHome:hub.tagAiTutor")}
                  title={t("studentHome:hub.speakingTitle")}
                  description={t("studentHome:hub.cardSpeakingDesc")}
                  className={cn("col-span-12", cardSpan)}
                  visual={
                    <div className="flex items-center gap-1 rounded-full bg-sky-100/70 border border-sky-200/60 px-2.5 py-1 text-[10px] font-extrabold text-sky-900 shadow-2xs">
                      <div className="flex items-center gap-0.5" aria-hidden>
                        <span className="h-2 w-0.5 animate-pulse rounded-full bg-sky-600" />
                        <span className="h-3.5 w-0.5 animate-pulse rounded-full bg-sky-600 delay-75" />
                        <span className="h-2.5 w-0.5 animate-pulse rounded-full bg-sky-600 delay-150" />
                        <span className="h-4 w-0.5 animate-pulse rounded-full bg-sky-600 delay-100" />
                      </div>
                      <span className="ml-0.5">
                        {t("studentHome:hub.tagAiTutor")}
                      </span>
                    </div>
                  }
                  onClick={() => onSelectCategory("roleplay")}
                />

                {/* 2. Self-study: questions from the school's bank, and the review of mistakes (Row 1 - Right) */}
                {!selfStudyReady && (
                  <ActionCard
                    icon={BookOpen}
                    accent="emerald"
                    tag={t("selfStudy:card.tag")}
                    title={t("selfStudy:card.title")}
                    description={t("selfStudy:card.description")}
                    className="col-span-12 sm:col-span-6"
                    visual={
                      <div className="flex items-center gap-1 rounded-full bg-emerald-100/80 border border-emerald-200/70 px-2.5 py-1 text-[10px] font-extrabold text-emerald-900 shadow-2xs">
                        <span>{t("selfStudy:card.tag")}</span>
                      </div>
                    }
                    onClick={() => navigate("/student/self-study")}
                  />
                )}

                {/* 3. Listening Video Hub (Row 2 - Left) */}
                <ActionCard
                  icon={Headphones}
                  accent="purple"
                  tag={t("studentHome:hub.tagYoutube")}
                  title={t("studentHome:hub.cardListeningTitle")}
                  description={t("studentHome:hub.cardListeningDesc")}
                  className={cn("col-span-12", cardSpan)}
                  visual={
                    <div className="flex items-center gap-1 rounded-full bg-purple-100/80 border border-purple-200/70 px-2 py-0.5 text-[10px] font-extrabold text-purple-900 shadow-2xs">
                      <span
                        className="size-1.5 rounded-full bg-purple-600 animate-ping"
                        aria-hidden
                      />
                      <span>{t("studentHome:hub.tagYoutube")}</span>
                    </div>
                  }
                  onClick={() => onSelectCategory("listening")}
                />

                {/* 4. Word Games & Dolphin Pond (Row 2 - Right) */}
                <ActionCard
                  icon={Gamepad2}
                  accent="rose"
                  tag={t("studentHome:hub.tagGames")}
                  title={t("studentHome:hub.gamesTitle")}
                  description={t("studentHome:hub.gamesDesc")}
                  className={cn("col-span-12", cardSpan)}
                  visual={
                    <div className="flex items-center gap-1 rounded-full bg-rose-100/80 border border-rose-200/70 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-900 shadow-2xs">
                      <Trophy size={11} className="text-rose-600" aria-hidden />
                      <span>{t("studentHome:hub.tagGames")}</span>
                    </div>
                  }
                  onClick={() => navigate("/student/games")}
                />
              </div>
            </section>
          </main>

          <aside className="min-w-0 space-y-4 lg:col-span-4">
            {/* Proficiency & Placement Test Card: Priority at top of sidebar */}
            <StudentProficiencyCard
              context={context}
              contextState={contextState}
            />

            {/* AI Coach Note: Speaking mistakes only (kept separate from teacher-authored class feedback) */}
            {ready && topMistake && (
              <Panel icon={Lightbulb} title={t("studentHome:hub.coachNote")}>
                <p className="text-sm text-ink leading-relaxed">{topMistake}</p>
              </Panel>
            )}

            {/* Teacher-authored assignment feedback shown under its own clear label */}
            {ready && context.lastMentorFeedback && (
              <Panel
                icon={MessageSquareQuote}
                title={t("studentHome:hub.mentorFeedbackTitle")}
                aside={t("studentHome:hub.mentorFeedbackSub")}
              >
                <p className="rounded-xl bg-brand-50 border border-brand-100/80 p-3 text-sm text-brand-900 leading-relaxed">
                  {context.lastMentorFeedback}
                </p>
              </Panel>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
