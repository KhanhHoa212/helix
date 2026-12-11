import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  History,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { computeLevelProgressVisual } from "@/features/student/self-study/levelProgressVisual";
import { SELF_STUDY_SKILL_ICONS } from "@/features/student/self-study/components/PracticeStage";
import {
  SESSION_SIZES,
  type SessionSize,
} from "@/features/student/self-study/sessionSize";
import type {
  SelfStudyOverview,
  SelfStudySkill,
  StartSelfStudyInput,
} from "@/features/student/self-study/types";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";

const RING_R = 19;
const RING_CIRC = 2 * Math.PI * RING_R;

const SKILL_RING_COLOR: Record<
  SelfStudySkill,
  { stroke: string; icon: string; badgeBg: string; badgeText: string }
> = {
  Grammar: {
    stroke: "#f59e0b",
    icon: "text-[var(--hub-amber)]",
    badgeBg: "bg-[var(--hub-amber-soft)]",
    badgeText: "text-[var(--hub-amber)]",
  },
  Vocabulary: {
    stroke: "#10b981",
    icon: "text-[var(--hub-teal-ink)]",
    badgeBg: "bg-[var(--hub-teal-soft)]",
    badgeText: "text-[var(--hub-teal-ink)]",
  },
  Reading: {
    stroke: "#0ea5e9",
    icon: "text-[var(--hub-brand-ink)]",
    badgeBg: "bg-[var(--hub-brand-soft)]",
    badgeText: "text-[var(--hub-brand-ink)]",
  },
};

export interface QuickSelfStudyStripProps {
  overview: SelfStudyOverview | null;
  suggestedSkill: SelfStudySkill | null;
  sessionSize: SessionSize;
  /** Shown inline only when the Voyage Map's gear popover is not mounted (e.g. placement-first or legacy server). */
  onSessionSizeChange?: (size: SessionSize) => void;
  isStarting: boolean;
  startingSkill: string | null;
  onStartSkill: (input: StartSelfStudyInput) => void;
}

/**
 * Floating 1-tap Self-Study row (Model 1): zero nested wrapper box, identical
 * 3D tactile material as the Voyage Map, skill icons inside clean progress rings
 * (zero ambiguous percentage numbers!), plain level-progress copy, and an inline
 * mistake-review pill when open mistakes exist.
 */
export function QuickSelfStudyStrip({
  overview,
  suggestedSkill,
  sessionSize,
  onSessionSizeChange,
  isStarting,
  startingSkill,
  onStartSkill,
}: QuickSelfStudyStripProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // Fallback for an older server without self-study session tables: single tactile card to /student/self-study.
  if (!overview) {
    return (
      <section aria-labelledby="hub-self-study-fallback" className="space-y-2.5">
        <button
          type="button"
          onClick={() => navigate("/student/self-study")}
          className="hub-tactile-card group flex w-full cursor-pointer items-center justify-between gap-4 rounded-2xl px-4 py-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--hub-teal-soft)] text-[var(--hub-teal-ink)]">
              <BookOpen size={20} aria-hidden />
            </span>
            <div className="min-w-0">
              <h3
                id="hub-self-study-fallback"
                className="text-sm font-extrabold text-ink"
              >
                {t("selfStudy:card.title")}
              </h3>
              <p className="mt-0.5 text-xs text-ink-muted">
                {t("selfStudy:card.description")}
              </p>
            </div>
          </div>
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--hub-surface-2)] text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--hub-brand)]">
            <ArrowRight size={16} aria-hidden />
          </span>
        </button>
      </section>
    );
  }

  return (
    <section
      data-hub-self-study="ready"
      aria-labelledby="hub-self-study-title"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3
            id="hub-self-study-title"
            className="text-xs font-extrabold uppercase tracking-wider text-ink-subtle"
          >
            {t("studentHome:hub.quickStudyHeading", { count: sessionSize })}
          </h3>
          <Link
            to="/student/self-study"
            data-hub-self-study-more
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold text-[var(--hub-brand-ink)] transition-colors hover:bg-[var(--hub-brand-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <History size={12} aria-hidden />
            <span>{t("selfStudy:hub.more")}</span>
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onSessionSizeChange && (
            <div
              role="radiogroup"
              aria-label={t("selfStudy:size.label")}
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--hub-border)] bg-[var(--hub-surface)] p-0.5"
            >
              {SESSION_SIZES.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={sessionSize === option}
                  aria-label={t("selfStudy:size.optionLabel", {
                    count: option,
                  })}
                  data-hub-session-size={option}
                  onClick={() => onSessionSizeChange(option)}
                  className={cn(
                    "cursor-pointer rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sessionSize === option
                      ? "bg-[var(--hub-brand)] text-white"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          )}

          {overview.openMistakeCount > 0 && (
            <Link
              to="/student/self-study?review=1"
              data-hub-mistakes
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--hub-amber-soft)] px-3 py-1 text-xs font-bold text-[var(--hub-amber)] transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RotateCcw size={12} aria-hidden />
              <span>
                {t("selfStudy:hub.mistakes", {
                  count: overview.openMistakeCount,
                })}
              </span>
              <ArrowRight size={12} aria-hidden />
            </Link>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {overview.skills.map((state) => {
          const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
          const ringTheme = SKILL_RING_COLOR[state.skill];
          const suggested = suggestedSkill === state.skill;
          const waiting = startingSkill === state.skill;
          const progressVisual =
            state.available && state.levelProgress
              ? computeLevelProgressVisual(state.levelProgress)
              : null;
          const pct = progressVisual ? progressVisual.percent : 0;
          const dashOffset =
            RING_CIRC - (RING_CIRC * Math.min(100, Math.max(0, pct))) / 100;

          const subtitle = !state.available
            ? t("selfStudy:notEnough")
            : progressVisual
              ? t(progressVisual.labelKey, progressVisual.values)
              : t(`selfStudy:skillHints.${state.skill}`);

          return (
            <button
              key={state.skill}
              type="button"
              data-hub-skill={state.skill}
              data-suggested={suggested || undefined}
              disabled={!state.available || isStarting}
              onClick={() =>
                state.openSessionId
                  ? navigate(
                      `/student/self-study?session=${state.openSessionId}`,
                    )
                  : onStartSkill({ skill: state.skill })
              }
              className={cn(
                "hub-tactile-card group flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:opacity-55 disabled:hover:translate-y-0",
                suggested &&
                  state.available &&
                  "border-[var(--hub-brand)] border-b-[var(--hub-brand-lip)]",
              )}
            >
              <div className="flex min-w-0 items-center gap-3">
                {/* Skill Icon inside Subtle Progress Ring (ZERO ambiguous % numbers!) */}
                <div className="relative grid size-11 shrink-0 place-items-center">
                  <svg
                    className="size-11 -rotate-90"
                    viewBox="0 0 44 44"
                    aria-hidden="true"
                  >
                    <circle
                      cx="22"
                      cy="22"
                      r={RING_R}
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.1"
                      strokeWidth="3.5"
                    />
                    {state.available && pct > 0 && (
                      <circle
                        cx="22"
                        cy="22"
                        r={RING_R}
                        fill="none"
                        stroke={
                          suggested ? "#f59e0b" : ringTheme.stroke
                        }
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray={RING_CIRC}
                        strokeDashoffset={dashOffset}
                      />
                    )}
                  </svg>
                  <span
                    className={cn(
                      "absolute",
                      suggested ? "text-[var(--hub-amber)]" : ringTheme.icon,
                    )}
                  >
                    <Icon size={17} aria-hidden />
                  </span>
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-extrabold text-ink">
                      {t(`selfStudy:skills.${state.skill}`)}
                    </span>
                    {state.available && (
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums",
                          ringTheme.badgeBg,
                          ringTheme.badgeText,
                        )}
                      >
                        {state.practiceLevel}
                      </span>
                    )}
                    {state.available && state.openSessionId ? (
                      <span className="rounded-full bg-[var(--hub-brand-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--hub-brand-ink)]">
                        {t("selfStudy:continue")}
                      </span>
                    ) : (
                      suggested &&
                      state.available && (
                        <span className="rounded-full bg-[var(--hub-amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--hub-amber)]">
                          {t("studentHome:hub.priorityBadge")}
                        </span>
                      )
                    )}
                  </div>
                  <p className="mt-0.5 truncate text-xs text-ink-muted">
                    {subtitle}
                  </p>
                </div>
              </div>

              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-xl transition-transform group-hover:translate-x-0.5",
                  suggested && state.available
                    ? "bg-[var(--hub-brand)] text-white"
                    : "bg-[var(--hub-surface-2)] text-ink-muted group-hover:text-[var(--hub-brand-ink)]",
                )}
              >
                {waiting ? (
                  <Loader2 size={15} className="animate-spin" aria-hidden />
                ) : (
                  <ArrowRight size={15} aria-hidden />
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
