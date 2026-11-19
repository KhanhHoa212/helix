import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Check,
  Flame,
  Headphones,
  Lightbulb,
  Mic,
  RotateCcw,
  Target,
  Gamepad2,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui";
import { useTranslation } from "@/shared/i18n";
import { StudentProficiencyCard } from "../../placement/components/StudentProficiencyCard";
import { cn } from "@/shared/utils/cn";
import { formatMistakeTag } from "../utils/formatMistake";
import type {
  PracticeCategory,
  SkillFocus,
  StudentAiContextSummary,
} from "../types";

export interface AiPracticeHubViewProps {
  context: StudentAiContextSummary;
  /** True once the student's context has loaded. Until then the hub shows a loading or error state, never defaults. */
  hasContext?: boolean;
  /** True when loading the context failed and nothing is being retried. */
  isContextError?: boolean;
  onRetryContext?: () => void;
  onSelectCategory: (
    category: PracticeCategory,
    options?: { skillFocus?: SkillFocus },
  ) => void;
}

const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

/** A whole card is one real button: one tab stop, no interactive element nested inside. */
function ActionCard({
  icon: Icon,
  title,
  description,
  tag,
  accent = "sky",
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  tag?: string;
  accent?: "sky" | "amber" | "emerald" | "purple";
  onClick: () => void;
}) {
  const accentStyles = {
    sky: "bg-sky-50 text-sky-700 group-hover:bg-sky-100/80 group-hover:text-sky-800",
    amber:
      "bg-amber-50 text-amber-700 group-hover:bg-amber-100/80 group-hover:text-amber-800",
    emerald:
      "bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100/80 group-hover:text-emerald-800",
    purple:
      "bg-purple-50 text-purple-700 group-hover:bg-purple-100/80 group-hover:text-purple-800",
  }[accent];

  const borderHover = {
    sky: "hover:border-sky-300 hover:bg-sky-50/20",
    amber: "hover:border-amber-300 hover:bg-amber-50/20",
    emerald: "hover:border-emerald-300 hover:bg-emerald-50/20",
    purple: "hover:border-purple-300 hover:bg-purple-50/20",
  }[accent];

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex w-full cursor-pointer flex-col gap-3.5 rounded-2xl border border-line bg-white p-4 sm:p-5 text-left transition-all hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        borderHover,
      )}
    >
      <span className="flex items-center justify-between">
        <span
          className={cn(
            "grid size-10 place-items-center rounded-xl transition-colors",
            accentStyles,
          )}
        >
          <Icon size={20} aria-hidden />
        </span>
        <div className="flex items-center gap-2">
          {tag && (
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
              {tag}
            </span>
          )}
          <ArrowRight
            size={16}
            className="text-slate-300 group-hover:text-brand-700 group-hover:translate-x-0.5 transition-all"
            aria-hidden
          />
        </div>
      </span>
      <span className="space-y-1">
        <span className="block text-base font-semibold text-ink group-hover:text-brand-900 transition-colors">
          {title}
        </span>
        <span className="block text-sm text-ink-muted leading-relaxed">
          {description}
        </span>
      </span>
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
    <section className="space-y-4 rounded-2xl border border-line bg-white p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-ink">
          <Icon size={17} className="text-brand-700" aria-hidden />
          {title}
        </h2>
        {aside && (
          <span className="text-[13px] font-medium text-ink-muted">
            {aside}
          </span>
        )}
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
  // Everything that depends on the student's own data (next step, streak, week, level, notes) is shown only when it
  // has really loaded. A failed or pending load must not look like "nothing to review".
  const contextState: "ready" | "loading" | "error" = hasContext
    ? "ready"
    : isContextError
      ? "error"
      : "loading";
  const ready = contextState === "ready";
  // Only a measured level is shown here: effectiveCefrLevel is the level the AI works at and may never have been measured.
  const measuredLevel =
    context.placementLevel ?? context.placementEvidence?.estimatedCefr ?? null;
  const streak = context.streakDays ?? 0;
  const activeDays = new Set(context.weeklyActiveDays ?? []);
  const today = (new Date().getDay() + 6) % 7; // 0 = Mon … 6 = Sun
  // One suggestion, chosen from what the student actually has: a recorded mistake to review, else a first
  // conversation. Nothing here is a made-up default.
  const topMistake = context.activeWeaknesses[0]
    ? formatMistakeTag(context.activeWeaknesses[0])
    : null;
  const nextStep = topMistake
    ? {
        category: "workout" as const,
        title: t("studentHome:hub.nextStepMistakeTitle"),
        body: t("studentHome:hub.nextStepMistakeBody", { mistake: topMistake }),
      }
    : {
        category: "roleplay" as const,
        title: t("studentHome:hub.nextStepFirstTitle"),
        body: t("studentHome:hub.nextStepFirstBody"),
      };

  return (
    <div className="h-full overflow-y-auto px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8 pb-12">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-ink">
              {t("studentHome:hub.aiPracticeTitle")}
            </h1>
            <p className="mt-1 text-[15px] text-ink-muted">
              {t("studentHome:hub.aiPracticeSubtitle")}
            </p>
          </div>
          {contextState === "loading" ? (
            <div
              aria-hidden
              className="h-8 w-28 animate-pulse rounded-full bg-slate-200"
            />
          ) : ready ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3.5 py-1 text-sm font-semibold text-brand-900">
              {measuredLevel ? (
                <>
                  <span>
                    {t("assessments:adaptive.levelLabel", {
                      level: measuredLevel,
                    })}
                  </span>
                  <span className="text-xs font-medium text-ink-muted">
                    {t("assessments:adaptive.provisionalShort")}
                  </span>
                </>
              ) : (
                <span className="font-medium text-ink-muted">
                  {t("studentHome:hub.levelPillUnknown")}
                </span>
              )}
            </span>
          ) : null}
        </header>

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <main className="space-y-8 lg:col-span-8">
            {/* Suggested next step */}
            <section
              data-hub-context={contextState}
              aria-busy={contextState === "loading"}
              {...(contextState === "loading"
                ? { "aria-label": t("studentHome:hub.contextLoading") }
                : { "aria-labelledby": "today-title" })}
              className="relative overflow-hidden rounded-2xl border border-sky-200/70 bg-gradient-to-br from-sky-50/70 via-white to-amber-50/40 p-6 shadow-sm"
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
                    className="ml-auto h-9 w-28 animate-pulse rounded-lg bg-slate-200"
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
                    >
                      {t("common:actions.retry")}
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-900">
                      <span
                        className="size-2 rounded-full bg-amber-500 animate-pulse"
                        aria-hidden
                      />
                      {t("studentHome:hub.nextStepLabel")}
                    </p>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/90 px-3 py-1 text-xs font-bold text-amber-900 border border-amber-200/60">
                      <Flame size={14} className="text-amber-600" aria-hidden />
                      {streak > 0
                        ? t("studentHome:hub.streakDays", { count: streak })
                        : t("studentHome:hub.streakStart")}
                    </span>
                  </div>
                  <h2
                    id="today-title"
                    className="mt-2 text-xl font-bold tracking-tight text-ink"
                  >
                    {nextStep.title}
                  </h2>
                  <p className="mt-1 max-w-xl text-sm text-ink-muted leading-relaxed">
                    {nextStep.body}
                  </p>
                  <div className="mt-5 flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-100">
                    <Button
                      variant="primary"
                      icon={ArrowRight}
                      onClick={() => onSelectCategory(nextStep.category)}
                    >
                      {t("studentHome:hub.start")}
                    </Button>
                  </div>
                </>
              )}
            </section>

            {/* Word Quest Interactive Game Spotlight */}
            <section
              onClick={() => onSelectCategory("dictation-game")}
              className="group relative overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-slate-900 via-brand-950 to-indigo-950 p-5 sm:p-6 text-white shadow-md cursor-pointer transition-all hover:shadow-lg hover:border-brand-400"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 max-w-xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-black text-amber-200">
                      <Gamepad2 size={12} />
                      {t("dictation.lobby.eyebrow")}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-sky-200">
                      <Headphones size={11} />
                      {t("dictation.modes.listenShort")}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                      <BookOpen size={11} />
                      {t("dictation.modes.meaningShort")}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-white m-0">
                    {t("dictation.lobby.featuredTitle")}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed m-0">
                    {t("dictation.lobby.featuredDesc")}
                  </p>
                </div>

                <Button
                  icon={Gamepad2}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCategory("dictation-game");
                  }}
                  className="shrink-0 bg-gradient-to-r from-amber-500 to-orange-500 border-amber-500 text-white hover:brightness-110"
                >
                  {t("dictation.lobby.featuredCta")}
                </Button>
              </div>
            </section>

            {/* Practice Categories Grid */}
            <section aria-labelledby="skills-title" className="space-y-3">
              <h2
                id="skills-title"
                className="text-[13px] font-semibold text-ink-muted uppercase tracking-wider"
              >
                {t("studentHome:hub.skillsHeading")}
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <ActionCard
                  icon={Mic}
                  accent="sky"
                  tag={t("studentHome:hub.tagAiTutor")}
                  title={t("studentHome:hub.speakingTitle")}
                  description={t("studentHome:hub.cardSpeakingDesc")}
                  onClick={() => onSelectCategory("roleplay")}
                />
                <ActionCard
                  icon={Target}
                  accent="amber"
                  tag={t("studentHome:hub.tagAdaptive")}
                  title={t("studentHome:hub.workoutTitle")}
                  description={t("studentHome:hub.cardWorkoutDesc")}
                  onClick={() => onSelectCategory("workout")}
                />
                <ActionCard
                  icon={BookOpen}
                  accent="emerald"
                  tag={t("studentHome:hub.tagDrills")}
                  title={t("studentHome:hub.grammarTitle")}
                  description={t("studentHome:hub.cardGrammarDesc")}
                  onClick={() =>
                    onSelectCategory("skill-drill", {
                      skillFocus: "grammar-vocabulary",
                    })
                  }
                />
                <ActionCard
                  icon={Headphones}
                  accent="purple"
                  tag={t("studentHome:hub.tagYoutube")}
                  title={t("studentHome:hub.cardListeningTitle")}
                  description={t("studentHome:hub.cardListeningDesc")}
                  onClick={() => onSelectCategory("listening")}
                />
                <ActionCard
                  icon={Gamepad2}
                  accent="amber"
                  tag={t("dictation.lobby.eyebrow")}
                  title={t("dictation.lobby.featuredTitle")}
                  description={t("dictation.lobby.featuredDesc")}
                  onClick={() => onSelectCategory("dictation-game")}
                />
              </div>
            </section>
          </main>

          <aside className="space-y-6 lg:col-span-4">
            {/* Weekly Activity: real data only, a placeholder while loading, nothing when the load failed. */}
            {contextState === "loading" && (
              <section
                aria-hidden
                className="space-y-4 rounded-2xl border border-line bg-white p-5"
              >
                <div className="h-4 w-24 animate-pulse rounded bg-slate-200" />
                <div className="flex items-center justify-between gap-1">
                  {WEEKDAYS.map((day) => (
                    <div
                      key={day}
                      className="size-8 animate-pulse rounded-xl bg-slate-200"
                    />
                  ))}
                </div>
              </section>
            )}
            {ready && (
              <Panel
                icon={Flame}
                title={t("studentHome:hub.thisWeek")}
                aside={t("studentHome:hub.daysOfSeven", {
                  active: activeDays.size,
                })}
              >
                <ol className="flex items-center justify-between gap-1">
                  {WEEKDAYS.map((day, idx) => {
                    const done = activeDays.has(idx);
                    const isToday = idx === today;
                    return (
                      <li
                        key={idx}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <span
                          className="text-[13px] font-medium text-ink-muted"
                          aria-hidden
                        >
                          {t(`studentHome:hub.weekdays.${day}.short`)}
                        </span>
                        <span
                          className={cn(
                            "grid size-8 place-items-center rounded-xl",
                            done
                              ? "bg-brand-600 text-white"
                              : isToday
                                ? "bg-accent-100 text-accent-800 ring-2 ring-accent-600"
                                : "bg-slate-100 text-ink-subtle",
                          )}
                        >
                          {done ? (
                            <Check size={14} strokeWidth={3} aria-hidden />
                          ) : null}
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
              </Panel>
            )}

            {/* Proficiency & Placement Test Card */}
            <StudentProficiencyCard
              context={context}
              contextState={contextState}
            />

            {/* Coach & Mentor Note: only what the student really has; nothing is shown when there is neither. */}
            {ready && (topMistake || context.lastMentorFeedback) && (
              <Panel icon={Lightbulb} title={t("studentHome:hub.coachNote")}>
                <div className="space-y-3 text-sm">
                  {topMistake && <p className="text-ink">{topMistake}</p>}
                  {context.lastMentorFeedback && (
                    <p className="rounded-xl bg-brand-50 p-3 text-brand-900">
                      <span className="font-semibold">
                        {t("studentHome:hub.mentorPrefix")}
                      </span>
                      {context.lastMentorFeedback}
                    </p>
                  )}
                </div>
              </Panel>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}
