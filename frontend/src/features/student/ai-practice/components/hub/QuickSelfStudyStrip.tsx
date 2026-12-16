import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  History,
  Layers,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { SKILL_VISUALS } from "@/features/student/proficiency/components/skillVisuals";
import { computeLevelProgressVisual } from "@/features/student/self-study/levelProgressVisual";
import type { SessionSize } from "@/features/student/self-study/sessionSize";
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
    iconText: string;
  }
> = {
  Grammar: {
    barColor: "#4f46e5",
    iconText: "text-indigo-600",
  },
  Vocabulary: {
    barColor: "#10b981",
    iconText: "text-emerald-600",
  },
  Reading: {
    barColor: "#0284c7",
    iconText: "text-sky-600",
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
 * Houses its header and history trigger inside one cohesive card matching
 * today's focus and Fix your mistakes. Syncs icons/colors with the Proficiency Profile, shows the
 * next CEFR target (`nextLevel`) at the end of each progress bar, and highlights the priority skill.
 */
export function QuickSelfStudyStrip({
  overview,
  status,
  onRetry,
  suggestedSkill,
  highlightSkill = null,
  sessionSize,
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
            className="h-48 w-full animate-pulse rounded-2xl border border-line bg-surface-muted"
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
      className="overflow-hidden rounded-2xl border border-line bg-surface"
    >
      {/* Integrated Card Header: Title + History */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-line px-5 py-3.5">
        <h3
          id="hub-self-study-title"
          className="truncate text-sm font-bold tracking-tight text-ink"
        >
          {t("studentHome:hub.skillProgressHeading")}
        </h3>

        <button
          type="button"
          data-hub-self-study-more
          aria-haspopup="dialog"
          onClick={onOpenHistory}
          className="inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <History size={13} aria-hidden />
          <span>{t("selfStudy:hub.more")}</span>
        </button>
      </div>

      {/* 3 Clean Editorial Skill Rows (no pastel icon boxes, no 3 repetitive pill buttons) */}
      <div className="divide-y divide-line">
        {overview.skills.map((state) => {
          const Icon = SKILL_VISUALS[state.skill]?.icon ?? BookOpen;
          const palette = SKILL_PALETTE[state.skill];
          const suggested = suggestedSkill === state.skill;
          const highlighted = highlightSkill === state.skill;
          const waiting = startingSkill === state.skill;
          const progressVisual =
            state.available && state.levelProgress
              ? computeLevelProgressVisual(state.levelProgress)
              : null;
          const pct = progressVisual ? progressVisual.percent : 0;
          const isMaxedOut = Boolean(
            state.available &&
              state.levelProgress &&
              !state.levelProgress.nextLevel &&
              !state.levelProgress.readyForPlacementRetake,
          );
          const barColor =
            progressVisual?.tone === "amber"
              ? "#f59e0b"
              : isMaxedOut
                ? "#34d399"
                : progressVisual?.tone === "emerald"
                  ? "#10b981"
                  : palette.barColor;

          const nextTargetLevel =
            state.available && state.levelProgress?.nextLevel
              ? state.levelProgress.nextLevel
              : null;

          // Single clean CEFR range (e.g. "B2 → C1" or "C2") instead of repeating levels across 4 labels.
          const compactLevel = !state.available
            ? t("selfStudy:notEnough")
            : nextTargetLevel
              ? `${state.practiceLevel} → ${nextTargetLevel}`
              : state.practiceLevel;

          const progressLabel =
            state.available && progressVisual
              ? t(progressVisual.labelKey, progressVisual.values)
              : t(`selfStudy:skillHints.${state.skill}`);

          const actionText = !state.available
            ? t("selfStudy:notEnough")
            : state.openSessionId
              ? t("studentHome:hub.continueSkill")
              : state.skill === "Reading"
                ? t("studentHome:hub.startReadingPassage")
                : t("studentHome:hub.startSkillCount", { count: sessionSize });
          const emphasizeRow =
            state.available && (suggested || Boolean(state.openSessionId));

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
                "group flex w-full cursor-pointer flex-col gap-2.5 border-l-[3px] px-5 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:cursor-default disabled:opacity-55 disabled:hover:bg-transparent sm:flex-row sm:items-center sm:gap-5",
                highlighted
                  ? "border-l-[var(--hub-brand)] bg-[var(--hub-brand-soft)] ring-2 ring-inset ring-[var(--hub-brand)]"
                  : emphasizeRow
                    ? "border-l-brand-600 bg-brand-50/40 hover:bg-brand-50/60"
                    : "border-l-transparent hover:bg-surface-muted/55",
              )}
            >
              {/* Left: Bare Colored Skill Icon + Skill Name & Single CEFR Step */}
              <div className="flex min-w-0 items-center gap-3 sm:w-44 sm:shrink-0">
                <Icon
                  size={17}
                  strokeWidth={2}
                  className={cn("shrink-0", palette.iconText)}
                  aria-hidden
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-ink">
                      {t(`selfStudy:skills.${state.skill}`)}
                    </span>
                    {suggested && state.available && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                        <span
                          className="size-1.5 rounded-full bg-amber-500"
                          aria-hidden
                        />
                        <span>{t("studentHome:hub.priorityBadge")}</span>
                      </span>
                    )}
                  </div>
                  <p className="truncate text-xs font-medium text-ink-muted tabular-nums">
                    {compactLevel}
                  </p>
                </div>
              </div>

              {/* Middle: Clean Progress Bar + Single Caption */}
              <div className="min-w-0 flex-1 space-y-1.5">
                {state.available && progressVisual && (
                  <div className="h-2 w-full overflow-hidden rounded-full border border-line bg-surface-muted">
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

              {/* Right: Consistent Action Label across all rows (Priority row accented as a clean pill) */}
              <div className="flex shrink-0 items-center justify-end sm:min-w-[118px]">
                {state.available ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 whitespace-nowrap text-xs transition-colors",
                      emphasizeRow
                        ? "rounded-lg border border-brand-200/70 bg-surface px-3 py-1.5 font-bold text-brand-700 shadow-2xs group-hover:border-brand-600 group-hover:bg-brand-600 group-hover:text-white"
                        : "px-1 py-1 font-medium text-ink-muted group-hover:text-brand-700",
                    )}
                  >
                    <span>{actionText}</span>
                    {waiting ? (
                      <Loader2 size={13} className="animate-spin" aria-hidden />
                    ) : (
                      <ArrowRight
                        size={14}
                        className="transition-transform duration-150 group-hover:translate-x-0.5"
                        aria-hidden
                      />
                    )}
                  </span>
                ) : (
                  <span className="text-xs text-ink-subtle">—</span>
                )}
              </div>
            </button>
          );
        })}

        {canCombo && (
          <div className="flex items-center justify-between gap-3 bg-surface-muted/30 px-5 py-2.5">
            <button
              type="button"
              data-hub-combo
              disabled={isStarting}
              onClick={onStartCombo}
              className="group inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-ink-muted transition-colors hover:text-[var(--hub-brand-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
            >
              <Layers
                size={13}
                className="text-brand-600"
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
