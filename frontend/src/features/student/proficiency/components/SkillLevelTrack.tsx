import { Check } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { CEFR_LEVELS, levelIndex } from "../proficiencyModel";
import { cn } from "@/shared/utils/cn";

/**
 * CEFR Progression Track:
 * - emphasis=true: Connected Milestone Rail across all 7 CEFR checkpoints.
 * - compact=true: Ultra-slim 7-segment progress strip for Skill Quick-Selector tiles.
 * - default: 7-segment bar with stage progress counter & next level label.
 */
export function SkillLevelTrack({
  level,
  label,
  emphasis = false,
  compact = false,
  announce = true,
  tone = "brand",
}: {
  level: string | null;
  /** The sentence a screen reader gets for the whole row. */
  label: string;
  emphasis?: boolean;
  compact?: boolean;
  /** Whether to expose role="img" and data-level-track on this instance. */
  announce?: boolean;
  /** Color accent for compact horizontal CEFR bars ("amber" for priority, "emerald" for strength, "brand" default). */
  tone?: "brand" | "emerald" | "amber";
}) {
  const { t } = useTranslation();
  const reached = levelIndex(level);

  if (emphasis) {
    const nextLevel =
      reached !== null && reached < CEFR_LEVELS.length - 1
        ? CEFR_LEVELS[reached + 1]
        : null;
    const isTopLevel = reached === CEFR_LEVELS.length - 1;

    return (
      <div
        role="img"
        aria-label={label}
        data-level-track={level ?? "none"}
        className="select-none space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-ink-muted">
              {t("assessments:adaptive.profile.cefrPathLabel")}
            </span>
            <span className="text-ink-subtle" aria-hidden>
              ·
            </span>
            <span className="font-semibold text-ink tabular-nums">
              {reached !== null
                ? `${reached + 1}/${CEFR_LEVELS.length}`
                : "0/7"}
            </span>
          </div>

          {nextLevel ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink-muted">
              <span
                className="proficiency-target-dot size-1.5 rounded-full border-[1.5px] border-brand-600 bg-surface"
                aria-hidden
              />
              <span>
                {t("assessments:adaptive.profile.nextMilestone")}:{" "}
                <strong className="font-bold text-brand-700">
                  {nextLevel}
                </strong>
              </span>
            </span>
          ) : isTopLevel ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <Check size={11} strokeWidth={2.5} aria-hidden />
              <span>{t("assessments:adaptive.profile.topLevelReached")}</span>
            </span>
          ) : null}
        </div>

        <div className="grid grid-cols-7">
          {CEFR_LEVELS.map((step, index) => {
            const isCurrent = reached === index;
            const isPast = reached !== null && index < reached;
            const isNext = reached !== null && index === reached + 1;

            const segmentKind =
              reached === null
                ? "future"
                : index < reached
                  ? "done"
                  : index === reached
                    ? "next"
                    : "future";

            return (
              <div key={step} className="relative flex flex-col items-center">
                <div className="relative flex h-7 w-full items-center justify-center">
                  {index < CEFR_LEVELS.length - 1 && (
                    <span
                      aria-hidden
                      className={cn(
                        "pointer-events-none absolute left-1/2 top-1/2 z-0 w-full -translate-y-1/2 transition-colors duration-300",
                        segmentKind === "done"
                          ? "h-[3px] bg-brand-600"
                          : segmentKind === "next"
                            ? "proficiency-dash-flow"
                            : "h-[2px] bg-line",
                      )}
                    />
                  )}

                  {isCurrent ? (
                    <span className="relative z-10 flex size-6 items-center justify-center rounded-full bg-brand-600 ring-4 ring-brand-600/15">
                      <span
                        aria-hidden
                        className="proficiency-beacon-ring pointer-events-none absolute inset-0 rounded-full bg-brand-500/45"
                      />
                      <span className="relative size-2 rounded-full bg-white" />
                    </span>
                  ) : isPast ? (
                    <span className="relative z-10 flex size-5 items-center justify-center rounded-full bg-brand-600 text-white">
                      <Check size={11} strokeWidth={3} aria-hidden />
                    </span>
                  ) : isNext ? (
                    <span className="relative z-10 flex size-5 items-center justify-center rounded-full border-2 border-brand-500 bg-surface">
                      <span className="proficiency-target-dot size-1.5 rounded-full bg-brand-500" />
                    </span>
                  ) : (
                    <span className="relative z-10 size-2.5 rounded-full border-2 border-line bg-surface" />
                  )}
                </div>

                <div className="mt-1.5 flex flex-col items-center text-center">
                  {isCurrent ? (
                    <>
                      <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-bold leading-tight text-white sm:text-[11px]">
                        {step}
                      </span>
                      <span className="mt-1 hidden whitespace-nowrap text-[10px] font-medium leading-none text-brand-700 sm:block">
                        {t("assessments:adaptive.profile.currentMilestone")}
                      </span>
                    </>
                  ) : (
                    <span
                      className={cn(
                        "py-0.5 text-[10px] leading-tight tabular-nums sm:text-xs",
                        isNext
                          ? "font-semibold text-brand-700"
                          : isPast
                            ? "font-medium text-ink"
                            : "font-medium text-ink-subtle",
                      )}
                    >
                      {step}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (compact) {
    const activeFill =
      tone === "amber"
        ? "bg-amber-500"
        : tone === "emerald"
          ? "bg-emerald-500"
          : "bg-brand-600";
    const pastFill =
      tone === "amber"
        ? "bg-amber-300"
        : tone === "emerald"
          ? "bg-emerald-300"
          : "bg-brand-300";

    return (
      <div
        role="img"
        aria-label={label}
        data-level-track={level ?? "none"}
        className="grid select-none grid-cols-7 gap-1.5"
      >
        {CEFR_LEVELS.map((step, index) => {
          const isCurrent = reached === index;
          const isPast = reached !== null && index < reached;
          return (
            <div
              key={step}
              className={cn(
                "h-2 rounded-sm transition-colors",
                isCurrent ? activeFill : isPast ? pastFill : "bg-line",
              )}
            />
          );
        })}
      </div>
    );
  }

  /* Standard 7-segment bar for Skill Detail Panel */
  return (
    <div
      role={announce ? "img" : undefined}
      aria-label={announce ? label : undefined}
      data-level-track={announce ? (level ?? "none") : undefined}
      className="select-none space-y-2"
    >
      <div className="flex items-center gap-1.5">
        {CEFR_LEVELS.map((step, index) => {
          const isCurrent = reached === index;
          const isPast = reached !== null && index < reached;

          return (
            <div
              key={step}
              title={`${step}${isCurrent ? ` (${t("assessments:adaptive.profile.currentMilestone")})` : ""}`}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-200",
                isCurrent
                  ? "bg-brand-600"
                  : isPast
                    ? "bg-brand-300"
                    : "bg-line",
              )}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink-muted tabular-nums">
          {reached !== null
            ? t("assessments:adaptive.profile.stageProgress", {
                current: reached + 1,
                total: 7,
                level: level ?? "",
              })
            : t("assessments:adaptive.profile.notMeasured")}
        </span>
        {reached !== null && reached < 6 && (
          <span className="text-xs font-medium text-ink-subtle">
            {t("assessments:adaptive.profile.nextBandLabel")}:{" "}
            <strong className="font-semibold text-ink">
              {CEFR_LEVELS[reached + 1]}
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}
