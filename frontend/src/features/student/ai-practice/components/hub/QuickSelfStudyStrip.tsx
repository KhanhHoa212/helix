import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  History,
  Layers,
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

const SKILL_PALETTE: Record<
  SelfStudySkill,
  {
    barColor: string;
    iconBg: string;
    iconText: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  Grammar: {
    barColor: "#f59e0b",
    iconBg: "bg-[var(--hub-amber-soft)]",
    iconText: "text-[var(--hub-amber)]",
    badgeBg: "bg-[var(--hub-amber-soft)]",
    badgeText: "text-[var(--hub-amber)]",
  },
  Vocabulary: {
    barColor: "#10b981",
    iconBg: "bg-[var(--hub-teal-soft)]",
    iconText: "text-[var(--hub-teal-ink)]",
    badgeBg: "bg-[var(--hub-teal-soft)]",
    badgeText: "text-[var(--hub-teal-ink)]",
  },
  Reading: {
    barColor: "#0ea5e9",
    iconBg: "bg-[var(--hub-brand-soft)]",
    iconText: "text-[var(--hub-brand-ink)]",
    badgeBg: "bg-[var(--hub-brand-soft)]",
    badgeText: "text-[var(--hub-brand-ink)]",
  },
};

export interface QuickSelfStudyStripProps {
  /** Null while it loads, when loading failed, or when the server has no self-study yet (`status` says which). */
  overview: SelfStudyOverview | null;
  status: "loading" | "error" | "notReady" | "ready";
  onRetry: () => void;
  suggestedSkill: SelfStudySkill | null;
  /** A skill an old link or the profile asked for (`?skill=`): its row is picked out. */
  highlightSkill?: SelfStudySkill | null;
  sessionSize: SessionSize;
  onSessionSizeChange?: (size: SessionSize) => void;
  isStarting: boolean;
  startingSkill: string | null;
  onStartSkill: (input: StartSelfStudyInput) => void;
  onStartCombo?: () => void;
  onOpenHistory: () => void;
}

/** The id of the strip's section, so the Hub can bring it into view. */
export const SELF_STUDY_SECTION_ID = "hub-self-study";

/**
 * Deep Skill Level-Up Studio (3 core written skills — Grammar, Vocabulary, Reading):
 * Surfaces truthful server-derived level-up progress (`computeLevelProgressVisual`),
 * distinguishes measured vs practice CEFR levels, and puts 1-tap question count,
 * mistake review, combo practice, and history right at the student's fingertips. It is the only place a self-study set is
 * chosen.
 */
export function QuickSelfStudyStrip({
  overview,
  status,
  onRetry,
  suggestedSkill,
  highlightSkill = null,
  sessionSize,
  onSessionSizeChange,
  isStarting,
  startingSkill,
  onStartSkill,
  onStartCombo,
  onOpenHistory,
}: QuickSelfStudyStripProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (!overview || status !== "ready") {
    if (status === "loading")
      return (
        <section
          id={SELF_STUDY_SECTION_ID}
          data-hub-self-study="loading"
          aria-busy="true"
          aria-label={t("common:states.loadingContent")}
          className="space-y-2.5"
        >
          <div
            aria-hidden
            className="h-4 w-40 animate-pulse rounded-md bg-surface-muted"
          />
          <div
            aria-hidden
            className="h-40 w-full animate-pulse rounded-2xl bg-surface-muted"
          />
        </section>
      );
    // The server has no self-study yet, or the overview did not load: one quiet row, never a way to another page.
    return (
      <section
        id={SELF_STUDY_SECTION_ID}
        data-hub-self-study={status === "error" ? "error" : "not-ready"}
        aria-labelledby="hub-self-study-unavailable"
        role={status === "error" ? "alert" : undefined}
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3.5"
      >
        <div className="flex min-w-0 items-center gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--hub-teal-soft)] text-[var(--hub-teal-ink)]">
            <BookOpen size={18} aria-hidden />
          </span>
          <div className="min-w-0">
            <h3
              id="hub-self-study-unavailable"
              className="text-sm font-bold text-ink"
            >
              {status === "error"
                ? t("common:states.loadFailed")
                : t("selfStudy:notReadyTitle")}
            </h3>
            {status !== "error" && (
              <p className="mt-0.5 text-xs text-ink-muted">
                {t("selfStudy:notReadyBody")}
              </p>
            )}
          </div>
        </div>
        {status === "error" && (
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-[var(--hub-brand-ink)] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <RotateCcw size={13} aria-hidden />
            <span>{t("common:actions.retry")}</span>
          </button>
        )}
      </section>
    );
  }

  const canCombo =
    Boolean(onStartCombo) &&
    overview.skills.some((s) => s.skill === "Grammar" && s.available) &&
    overview.skills.some((s) => s.skill === "Vocabulary" && s.available);

  return (
    <section
      id={SELF_STUDY_SECTION_ID}
      data-hub-self-study="ready"
      aria-labelledby="hub-self-study-title"
      className="space-y-2.5"
    >
      {/* Compact Editorial Toolbar: Heading + Flat Size Selector + History */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <h3
          id="hub-self-study-title"
          className="text-xs font-semibold uppercase tracking-wider text-ink-subtle"
        >
          {t("studentHome:hub.skillProgressHeading")}
        </h3>

        <div className="flex flex-wrap items-center gap-3">
          {onSessionSizeChange && (
            <div
              role="radiogroup"
              aria-label={t("selfStudy:size.label")}
              className="inline-flex items-center rounded-lg border border-line bg-surface p-0.5"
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
                    "cursor-pointer rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    sessionSize === option
                      ? "bg-surface-muted text-ink"
                      : "text-ink-muted hover:text-ink",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            data-hub-self-study-more
            aria-haspopup="dialog"
            onClick={onOpenHistory}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-ink-muted transition-colors hover:text-[var(--hub-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <History size={12} aria-hidden />
            <span>{t("selfStudy:hub.more")}</span>
          </button>
        </div>
      </div>

      {/* Unified Flat Panel with Crisp Hairline Rows (zero floating 3-card clutter) */}
      <div className="overflow-hidden rounded-2xl border border-line bg-surface divide-y divide-line">
        {overview.skills.map((state) => {
          const Icon = SELF_STUDY_SKILL_ICONS[state.skill];
          const palette = SKILL_PALETTE[state.skill];
          const suggested = suggestedSkill === state.skill;
          const highlighted = highlightSkill === state.skill;
          const waiting = startingSkill === state.skill;
          const progressVisual =
            state.available && state.levelProgress
              ? computeLevelProgressVisual(state.levelProgress)
              : null;
          const pct = progressVisual ? progressVisual.percent : 0;
          const barColor =
            progressVisual?.tone === "amber"
              ? "#f59e0b"
              : progressVisual?.tone === "emerald"
                ? "#10b981"
                : palette.barColor;

          const hasDistinctLevels =
            Boolean(state.measuredLevel) &&
            state.measuredLevel !== state.practiceLevel;
          const levelText = hasDistinctLevels
            ? t("studentHome:hub.measuredToPractice", {
                measured: state.measuredLevel!,
                practice: state.practiceLevel,
              })
            : state.practiceLevel;

          const progressLabel =
            state.available && progressVisual
              ? t(progressVisual.labelKey, progressVisual.values)
              : t(`selfStudy:skillHints.${state.skill}`);

          const actionText = !state.available
            ? t("selfStudy:notEnough")
            : state.openSessionId
              ? t("studentHome:hub.continueSkill")
              : t("studentHome:hub.startSkillCount", { count: sessionSize });

          return (
            <button
              key={state.skill}
              type="button"
              data-hub-skill={state.skill}
              data-suggested={suggested || undefined}
              data-preselected={highlighted || undefined}
              disabled={!state.available || isStarting}
              onClick={() =>
                state.openSessionId
                  ? navigate(
                      `/student/self-study?session=${state.openSessionId}`,
                    )
                  : onStartSkill({ skill: state.skill })
              }
              className={cn(
                "group flex w-full cursor-pointer flex-col gap-2.5 px-4 py-3.5 text-left transition-colors hover:bg-surface-muted/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent sm:flex-row sm:items-center sm:gap-4",
                highlighted &&
                  "bg-[var(--hub-brand-soft)] ring-2 ring-inset ring-[var(--hub-brand)]",
              )}
            >
              {/* Left: Icon + Skill Name & Inline Level */}
              <div className="flex min-w-0 items-center gap-3 sm:w-44 sm:shrink-0">
                <span
                  className={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl",
                    palette.iconBg,
                    palette.iconText,
                  )}
                >
                  <Icon size={17} aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-ink">
                      {t(`selfStudy:skills.${state.skill}`)}
                    </span>
                    {suggested && state.available && (
                      <span
                        className="size-1.5 shrink-0 rounded-full bg-[var(--hub-amber)]"
                        title={t("studentHome:hub.priorityBadge")}
                        aria-label={t("studentHome:hub.priorityBadge")}
                      />
                    )}
                  </div>
                  <p className="truncate text-xs text-ink-muted tabular-nums">
                    {state.available ? levelText : t("selfStudy:notEnough")}
                  </p>
                </div>
              </div>

              {/* Middle: Real Server Progress Bar + Honest Caption */}
              <div className="min-w-0 flex-1 space-y-1">
                {state.available && progressVisual && (
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(pct > 0 ? 5 : 0, Math.min(100, pct))}%`,
                        backgroundColor: barColor,
                      }}
                    />
                  </div>
                )}
                <p className="truncate text-xs text-ink-muted">
                  {progressLabel}
                </p>
              </div>

              {/* Right: Quiet Row Action (never competes with the Hero CTA) */}
              <div className="flex shrink-0 items-center justify-end gap-1.5 sm:w-28">
                {state.available ? (
                  <>
                    <span className="text-xs font-semibold text-ink-muted transition-colors group-hover:text-[var(--hub-brand-ink)]">
                      {actionText}
                    </span>
                    {waiting ? (
                      <Loader2
                        size={14}
                        className="animate-spin text-[var(--hub-brand-ink)]"
                        aria-hidden
                      />
                    ) : (
                      <ArrowRight
                        size={14}
                        className="text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--hub-brand-ink)]"
                        aria-hidden
                      />
                    )}
                  </>
                ) : (
                  <span className="text-xs text-ink-subtle">—</span>
                )}
              </div>
            </button>
          );
        })}

        {canCombo && (
          <div className="flex items-center justify-between gap-3 bg-surface-muted/40 px-4 py-2.5">
            <button
              type="button"
              data-hub-combo
              disabled={isStarting}
              onClick={onStartCombo}
              className="group inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-muted transition-colors hover:text-[var(--hub-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <Layers
                size={13}
                className="text-[var(--hub-brand-ink)]"
                aria-hidden
              />
              <span>{t("studentHome:hub.comboShort")}</span>
              <ArrowRight
                size={12}
                className="transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
