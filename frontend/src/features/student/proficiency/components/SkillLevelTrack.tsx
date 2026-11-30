import { Check } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { CEFR_LEVELS, levelIndex } from "../proficiencyModel";
import { cn } from "@/shared/utils/cn";

/**
 * CEFR Progression Track:
 * - emphasis=true: Connected Milestone Rail (continuous progress line from PreA1 to C2 with
 *   achieved check nodes, active beacon, dashed next-step link + target ring, and quiet remaining path).
 * - compact=true: Ultra-slim 7-segment progress strip for Master skill list rows.
 * - default: 7-segment bar with stage progress counter & next level label.
 */
export function SkillLevelTrack({
  level,
  label,
  emphasis = false,
  compact = false,
  announce = true,
}: {
  level: string | null;
  /** The sentence a screen reader gets for the whole row. */
  label: string;
  emphasis?: boolean;
  compact?: boolean;
  /** Whether to expose role="img" and data-level-track on this instance. */
  announce?: boolean;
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
        {/* Compact Journey Header: stage count on left, next milestone (or C2 mastery) on right */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-medium text-slate-500">
              {t("assessments:adaptive.profile.cefrPathLabel")}
            </span>
            <span className="text-slate-300" aria-hidden>
              ·
            </span>
            <span className="font-semibold text-slate-800 tabular-nums">
              {reached !== null
                ? `${reached + 1}/${CEFR_LEVELS.length}`
                : "0/7"}
            </span>
          </div>

          {nextLevel ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-200/80 bg-white/85 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 shadow-[0_1px_2px_rgb(8,46,79,0.03)]">
              <span
                className="proficiency-target-dot size-1.5 rounded-full border-[1.5px] border-brand-600 bg-white"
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
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <Check size={11} strokeWidth={2.5} aria-hidden />
              <span>{t("assessments:adaptive.profile.topLevelReached")}</span>
            </span>
          ) : null}
        </div>

        {/* Connected Milestone Rail: exact center-to-center connectors across all 7 CEFR checkpoints */}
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
                {/* Node & Seamless Inter-Node Connector Row (fixed 28px height so connector bisects nodes) */}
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
                            : "h-[2px] bg-slate-200/90",
                      )}
                    />
                  )}

                  {/* Checkpoint Node */}
                  {isCurrent ? (
                    <span className="relative z-10 flex size-6 items-center justify-center rounded-full bg-brand-600 ring-4 ring-sky-100 shadow-[0_2px_8px_rgb(13,121,199,0.32)]">
                      <span
                        aria-hidden
                        className="proficiency-beacon-ring pointer-events-none absolute inset-0 rounded-full bg-brand-500/45"
                      />
                      <span className="relative size-2 rounded-full bg-white" />
                    </span>
                  ) : isPast ? (
                    <span className="relative z-10 flex size-5 items-center justify-center rounded-full bg-brand-600 text-white shadow-[0_1px_2px_rgb(8,46,79,0.12)] transition-transform duration-200">
                      <Check size={11} strokeWidth={3} aria-hidden />
                    </span>
                  ) : isNext ? (
                    <span className="relative z-10 flex size-5 items-center justify-center rounded-full border-2 border-brand-500 bg-white shadow-[0_0_0_3px_rgba(240,249,255,0.95)]">
                      <span className="proficiency-target-dot size-1.5 rounded-full bg-brand-500" />
                    </span>
                  ) : (
                    <span className="relative z-10 size-2.5 rounded-full border-2 border-slate-300 bg-white" />
                  )}
                </div>

                {/* Checkpoint Label Row */}
                <div className="mt-1.5 flex flex-col items-center text-center">
                  {isCurrent ? (
                    <>
                      <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] sm:text-[11px] font-bold leading-tight text-white shadow-[0_1px_2px_rgb(8,46,79,0.14)]">
                        {step}
                      </span>
                      <span className="mt-1 hidden sm:block text-[10px] font-medium leading-none text-brand-700 whitespace-nowrap">
                        {t("assessments:adaptive.profile.currentMilestone")}
                      </span>
                    </>
                  ) : (
                    <span
                      className={cn(
                        "py-0.5 text-[10px] sm:text-xs leading-tight tabular-nums",
                        isNext
                          ? "font-semibold text-brand-700"
                          : isPast
                            ? "font-medium text-slate-700"
                            : "font-medium text-slate-400",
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
    return (
      <div
        role="img"
        aria-label={label}
        data-level-track={level ?? "none"}
        className="flex items-center gap-1 select-none"
      >
        {CEFR_LEVELS.map((step, index) => {
          const isCurrent = reached === index;
          const isPast = reached !== null && index < reached;
          return (
            <div
              key={step}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors",
                isCurrent
                  ? "bg-brand-600"
                  : isPast
                    ? "bg-brand-300"
                    : "bg-slate-200/70",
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
      className="space-y-2 select-none"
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
                    ? "bg-sky-300"
                    : "bg-slate-200/75",
              )}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-600 tabular-nums">
          {reached !== null
            ? t("assessments:adaptive.profile.stageProgress", {
                current: reached + 1,
                total: 7,
                level: level ?? "",
              })
            : t("assessments:adaptive.profile.notMeasured")}
        </span>
        {reached !== null && reached < 6 && (
          <span className="text-slate-400 font-medium text-xs">
            {t("assessments:adaptive.profile.nextBandLabel")}:{" "}
            <strong className="text-slate-800 font-semibold">
              {CEFR_LEVELS[reached + 1]}
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}
