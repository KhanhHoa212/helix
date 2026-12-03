import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Flame, History, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/shared/utils/cn";
import { useTranslation } from "@/shared/i18n";
import { useStartSelfStudy } from "../hooks/useStartSelfStudy";
import { SESSION_SIZES, useSessionSize } from "../sessionSize";
import type { SelfStudyOverview, SelfStudySkill } from "../types";
import { SELF_STUDY_SKILL_ICONS } from "./PracticeStage";

/** The same Bento tile surface the Learning Hub uses for its cards. */
const TILE_CLASS =
  "rounded-[22px] border border-[var(--blue-100)] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.04),0_10px_30px_rgb(8,46,79,0.05)]";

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
      className={cn(TILE_CLASS, "space-y-4 p-5 sm:p-6", className)}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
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

        <div
          role="radiogroup"
          aria-label={t("selfStudy:size.label")}
          className="grid shrink-0 grid-cols-4 gap-1 rounded-xl border border-slate-200/80 bg-slate-50/90 p-1 sm:inline-flex"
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
                "min-h-8 cursor-pointer whitespace-nowrap rounded-lg px-3 py-1 text-xs font-bold tabular-nums transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                size === option
                  ? "bg-brand-600 text-white shadow-sm"
                  : "text-ink-muted hover:bg-white hover:text-brand-700",
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {overview.skills.map((state) => {
          const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
          const suggested = suggestedSkill === state.skill;
          const open = Boolean(state.openSessionId);
          const waiting = startingSkill === state.skill;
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
                "group flex cursor-pointer flex-col gap-3 rounded-2xl border border-[var(--blue-100)] bg-white p-4 text-left transition-all hover:-translate-y-0.5 hover:border-brand-400 hover:shadow-[0_4px_16px_rgb(8,46,79,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-60 disabled:hover:translate-y-0 disabled:hover:border-[var(--blue-100)] disabled:hover:shadow-none",
                suggested && "border-brand-500 ring-2 ring-brand-500/30",
              )}
            >
              <span className="flex items-start justify-between gap-2">
                <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-brand-50 text-brand-700">
                  <Icon size={20} aria-hidden />
                </span>
                <span className="flex flex-wrap items-center justify-end gap-1.5">
                  {suggested && state.available && (
                    <Badge tone="success">{t("selfStudy:hub.suggested")}</Badge>
                  )}
                  {state.available && (
                    <Badge tone="info">
                      {state.measuredLevel &&
                      state.measuredLevel !== state.practiceLevel
                        ? t("selfStudy:assessedAndPractising", {
                            measured: state.measuredLevel,
                            practice: state.practiceLevel,
                          })
                        : t("selfStudy:practisingLevel", {
                            level: state.practiceLevel,
                          })}
                    </Badge>
                  )}
                </span>
              </span>
              <span className="flex-1 space-y-1">
                <span className="block text-sm font-extrabold text-[var(--blue-950)]">
                  {t(`selfStudy:skills.${state.skill}`)}
                </span>
                <span className="block text-xs leading-relaxed text-ink-muted">
                  {state.available
                    ? t(`selfStudy:skillHints.${state.skill}`)
                    : t("selfStudy:notEnough")}
                </span>
              </span>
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

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--blue-100)] pt-3 text-sm">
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
