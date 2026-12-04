import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Flame, History, Loader2, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { useStartSelfStudy } from "../hooks/useStartSelfStudy";
import {
  computeLevelProgressVisual,
  SELF_STUDY_SKILL_THEMES,
} from "../levelProgressVisual";
import { SESSION_SIZES, useSessionSize } from "../sessionSize";
import type { SelfStudyOverview, SelfStudySkill } from "../types";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

const SKILL_CARD_SURFACE: Record<SelfStudySkill, string> = {
  Grammar:
    "border-indigo-200/80 border-b-[3px] border-b-indigo-200 bg-gradient-to-b from-indigo-50/65 via-white to-white hover:border-indigo-300 hover:border-b-indigo-400",
  Vocabulary:
    "border-emerald-200/80 border-b-[3px] border-b-emerald-200 bg-gradient-to-b from-emerald-50/65 via-white to-white hover:border-emerald-300 hover:border-b-emerald-400",
  Reading:
    "border-sky-200/80 border-b-[3px] border-b-sky-200 bg-gradient-to-b from-sky-50/65 via-white to-white hover:border-sky-300 hover:border-b-sky-400",
};

/** Lighter container surface so the 3 tactile pastel skill cards stand out clearly. */
const SECTION_CLASS =
  "rounded-[24px] border border-[var(--blue-100)] bg-white/80 backdrop-blur-xs shadow-[0_2px_10px_rgb(8,46,79,0.04)]";

interface HubSelfStudySectionProps {
  overview: SelfStudyOverview;
  /** The skill the server's first practice suggestion names, so the card the student most likely wants stands out. */
  suggestedSkill: SelfStudySkill | null;
  className?: string;
}

/**
 * Written practice on the Learning Hub: one card per skill, the size of a set, and a link to the rest (history, review of
 * mistakes). A card starts the set and opens its first question, so the student never stops on the self-study home.
 * Shown only once the server can keep sessions; before that the Hub shows its plain card to the self-study page.
 */
export function HubSelfStudySection({
  overview,
  suggestedSkill,
  className,
}: HubSelfStudySectionProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [size, setSize] = useSessionSize();
  const { start, isStarting, startingSkill } = useStartSelfStudy();

  return (
    <section
      data-hub-self-study="ready"
      aria-labelledby="hub-self-study-title"
      className={cn(SECTION_CLASS, "space-y-3.5 p-4 sm:p-5", className)}
    >
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <h3
            id="hub-self-study-title"
            className="text-base font-extrabold text-[var(--blue-950)]"
          >
            {t("selfStudy:card.title")}
          </h3>
          <p className="text-xs leading-relaxed text-ink-muted">
            {t("selfStudy:hub.description")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            aria-hidden
            className="text-xs font-semibold text-ink-muted whitespace-nowrap"
          >
            {t("selfStudy:size.shortLabel")}
          </span>
          <div
            role="radiogroup"
            aria-label={t("selfStudy:size.label")}
            className="grid grid-cols-4 gap-1 rounded-xl border border-slate-200/80 bg-white/90 p-1 sm:inline-flex"
          >
            {SESSION_SIZES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={size === option}
                aria-label={t("selfStudy:size.optionLabel", { count: option })}
                data-hub-session-size={option}
                onClick={() => setSize(option)}
                className={cn(
                  "min-h-7 cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  size === option
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-ink-muted hover:bg-slate-50 hover:text-brand-700",
                )}
              >
                {option}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {overview.skills.map((state) => {
          const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
          const theme = SELF_STUDY_SKILL_THEMES[state.skill];
          const suggested = suggestedSkill === state.skill;
          const open = Boolean(state.openSessionId);
          const waiting = startingSkill === state.skill;
          const progressVisual =
            state.available && state.levelProgress
              ? computeLevelProgressVisual(state.levelProgress)
              : null;
          const progressBarColor =
            progressVisual?.tone === "amber"
              ? "bg-amber-500"
              : progressVisual?.tone === "emerald"
                ? "bg-emerald-500"
                : theme.barFill;

          return (
            <button
              key={state.skill}
              type="button"
              data-hub-skill={state.skill}
              data-suggested={suggested || undefined}
              disabled={!state.available || isStarting}
              // A set left open is carried on, not replaced: starting the skill again would end it.
              onClick={() =>
                state.openSessionId
                  ? navigate(
                      `/student/self-study?session=${state.openSessionId}`,
                    )
                  : start({ skill: state.skill })
              }
              className={cn(
                "group flex cursor-pointer flex-col gap-3 rounded-2xl border p-4 text-left shadow-[0_2px_8px_rgb(8,46,79,0.04)] transition-all hover:-translate-y-0.5 hover:shadow-[0_8px_22px_rgb(8,46,79,0.09)] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:border-slate-200 disabled:border-b disabled:bg-white disabled:bg-none disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:shadow-none",
                state.available
                  ? SKILL_CARD_SURFACE[state.skill]
                  : "border-slate-200 bg-white",
                suggested &&
                  state.available &&
                  "ring-2 ring-brand-500/35 shadow-[0_8px_24px_rgb(2,132,199,0.12)]",
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-2xl transition-transform group-hover:scale-[1.03]",
                    theme.iconBg,
                    theme.iconText,
                  )}
                >
                  <Icon size={20} aria-hidden />
                </span>
                <span className="flex flex-wrap items-center justify-end gap-1.5">
                  {suggested && state.available && (
                    <Badge tone="success">
                      <span className="inline-flex items-center gap-1">
                        <Sparkles size={10} aria-hidden />
                        {t("selfStudy:hub.suggested")}
                      </span>
                    </Badge>
                  )}
                  {state.available && (
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums",
                        theme.badgeBg,
                        theme.badgeText,
                      )}
                    >
                      {t("selfStudy:practisingLevel", {
                        level: state.practiceLevel,
                      })}
                    </span>
                  )}
                </span>
              </span>

              <span className="flex-1 space-y-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-extrabold text-[var(--blue-950)]">
                    {t(`selfStudy:skills.${state.skill}`)}
                  </span>
                  {state.available &&
                    state.measuredLevel &&
                    state.measuredLevel !== state.practiceLevel && (
                      <span className="text-[11px] font-medium tabular-nums text-ink-muted">
                        {t("selfStudy:hub.measuredShort", {
                          level: state.measuredLevel,
                        })}
                      </span>
                    )}
                </span>
                <span className="block text-xs leading-relaxed text-ink-muted">
                  {state.available
                    ? t(`selfStudy:skillHints.${state.skill}`)
                    : t("selfStudy:notEnough")}
                </span>
              </span>

              {progressVisual && (
                <span className="block space-y-1">
                  <span className="flex items-center justify-between gap-2 text-[11px] font-medium tabular-nums text-ink-muted">
                    <span
                      className={cn(
                        "truncate",
                        progressVisual.tone === "amber" &&
                          "font-semibold text-amber-800",
                      )}
                    >
                      {t(progressVisual.labelKey, progressVisual.values)}
                    </span>
                  </span>
                  <span
                    aria-hidden
                    className="block h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                  >
                    <span
                      className={cn(
                        "block h-full rounded-full transition-all duration-300",
                        progressBarColor,
                      )}
                      style={{
                        width: `${Math.max(progressVisual.percent, progressVisual.percent > 0 ? 6 : 0)}%`,
                      }}
                    />
                  </span>
                </span>
              )}

              {state.available && (
                <span className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                  <span className="flex items-center gap-1 text-sm font-bold text-brand-700">
                    {open ? t("selfStudy:hub.continue") : t("selfStudy:start")}
                    {waiting ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden />
                    ) : (
                      <ArrowRight
                        size={15}
                        className="transition-transform group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    )}
                  </span>
                  <span className="rounded-md bg-slate-100/90 px-2 py-0.5 text-[11px] font-bold tabular-nums text-ink-muted">
                    {state.skill === "Reading"
                      ? t("selfStudy:size.readingMeta")
                      : t("selfStudy:size.optionLabel", { count: size })}
                  </span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--blue-100)] pt-2.5 text-sm">
        {overview.openMistakeCount > 0 ? (
          <Link
            to="/student/self-study?review=1"
            data-hub-mistakes
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-amber-700 transition-colors hover:bg-amber-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Flame size={14} aria-hidden />
            {t("selfStudy:hub.mistakes", { count: overview.openMistakeCount })}
          </Link>
        ) : (
          <span />
        )}
        <Link
          to="/student/self-study"
          data-hub-self-study-more
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-semibold text-brand-700 transition-colors hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <History size={14} aria-hidden />
          {t("selfStudy:hub.more")}
        </Link>
      </div>
    </section>
  );
}
