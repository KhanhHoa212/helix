import { Check } from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { CEFR_LEVELS, levelIndex } from "../proficiencyModel";
import { cn } from "@/shared/utils/cn";

/**
 * Modern CEFR Progression Track:
 * - emphasis=true: Gamified Milestone Journey (Roadmap Stepper) with connecting rail,
 *   achieved checkmark nodes, pulsing current milestone badge, and upcoming targets.
 * - emphasis=false: Ultra-clean 7-segment Energy Bar with stage counter and next goal indicator.
 */
export function SkillLevelTrack({
  level,
  label,
  emphasis = false,
}: {
  level: string | null;
  /** The sentence a screen reader gets for the whole row. */
  label: string;
  emphasis?: boolean;
}) {
  const { t } = useTranslation();
  const reached = levelIndex(level);

  if (emphasis) {
    const progressPercent =
      reached !== null && reached >= 0 ? Math.round((reached / 6) * 100) : 0;

    return (
      <div
        role="img"
        aria-label={label}
        data-level-track={level ?? "none"}
        className="rounded-2xl border border-brand-100/70 bg-gradient-to-b from-white to-slate-50/70 p-4 sm:p-5 shadow-2xs space-y-4"
      >
        {/* Milestone Road Track */}
        <div className="relative flex items-center justify-between pt-1 pb-1 select-none">
          {/* Base Background Rail */}
          <div className="absolute top-5 left-5 right-5 h-1.5 -translate-y-1/2 rounded-full bg-slate-200/80" />

          {/* Active Filled Gradient Rail */}
          {reached !== null && reached > 0 && (
            <div
              className="absolute top-5 left-5 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-brand-600 via-sky-500 to-emerald-500 transition-all duration-300"
              style={{
                width: `calc(${progressPercent}% - (${progressPercent / 100} * 2.5rem))`,
              }}
            />
          )}

          {/* 7 Milestone Stations */}
          {CEFR_LEVELS.map((step, index) => {
            const isCurrent = reached === index;
            const isPast = reached !== null && index < reached;
            const isNext = reached !== null && index === reached + 1;

            return (
              <div
                key={step}
                className="relative z-10 flex flex-col items-center group flex-1 min-w-0"
              >
                {/* Milestone Node Container with unified center height */}
                <div className="h-10 flex items-center justify-center">
                  {isCurrent ? (
                    <div className="relative flex size-9 sm:size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-sky-600 text-white font-black text-xs sm:text-sm shadow-md ring-4 ring-brand-100 scale-110">
                      <span>{step}</span>
                      <span className="absolute -top-1 -right-1 flex size-2.5">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex size-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
                      </span>
                    </div>
                  ) : isPast ? (
                    <div className="flex size-7 sm:size-8 items-center justify-center rounded-full bg-brand-600 text-white font-bold shadow-2xs ring-2 ring-white transition-transform hover:scale-105">
                      <Check size={14} className="stroke-[3]" aria-hidden />
                    </div>
                  ) : isNext ? (
                    <div className="flex size-7 sm:size-8 items-center justify-center rounded-full bg-white text-brand-700 font-bold border-2 border-dashed border-brand-400 shadow-2xs transition-transform hover:scale-105">
                      <span className="size-2 rounded-full bg-brand-500" />
                    </div>
                  ) : (
                    <div className="flex size-6 sm:size-7 items-center justify-center rounded-full bg-slate-100 text-slate-400 border border-slate-200/80 shadow-2xs">
                      <span className="size-1.5 rounded-full bg-slate-300" />
                    </div>
                  )}
                </div>

                {/* Step Subtitle / Tag - Clean & Responsive */}
                <div className="mt-1.5 text-center min-h-[22px] sm:min-h-[38px] flex flex-col items-center justify-start w-full px-0.5">
                  <span
                    className={cn(
                      "text-[10px] sm:text-xs truncate max-w-full",
                      isCurrent
                        ? "font-extrabold text-brand-900"
                        : isPast
                          ? "font-semibold text-slate-700"
                          : isNext
                            ? "font-semibold text-brand-700"
                            : "font-medium text-slate-400",
                    )}
                  >
                    {step}
                  </span>

                  {/* Contextual Badges shown on tablet & desktop (sm+) */}
                  {isCurrent && (
                    <span className="mt-0.5 hidden sm:inline-block text-[10px] font-bold text-brand-800 bg-brand-100/90 px-1.5 py-0.5 rounded-full border border-brand-200/80 shadow-2xs whitespace-nowrap">
                      {t("assessments:adaptive.profile.currentMilestone")}
                    </span>
                  )}
                  {isNext && (
                    <span className="mt-0.5 hidden sm:inline-block text-[10px] font-semibold text-brand-700 bg-brand-50 px-1.5 py-0.5 rounded-md border border-brand-200/70 whitespace-nowrap">
                      {t("assessments:adaptive.profile.nextMilestone")}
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

  /* Compact 7-segment Energy Bar for Skill Cards */
  return (
    <div
      role="img"
      aria-label={label}
      data-level-track={level ?? "none"}
      className="space-y-2 select-none"
    >
      <div className="flex items-center gap-1 sm:gap-1.5">
        {CEFR_LEVELS.map((step, index) => {
          const isCurrent = reached === index;
          const isPast = reached !== null && index < reached;

          return (
            <div
              key={step}
              title={`${step}${isCurrent ? ` (${t("assessments:adaptive.profile.currentMilestone")})` : ""}`}
              className={cn(
                "h-2 flex-1 rounded-full transition-all duration-200",
                isCurrent
                  ? "bg-gradient-to-r from-brand-600 to-sky-500 ring-2 ring-brand-300 shadow-xs scale-y-125 z-10"
                  : isPast
                    ? "bg-brand-500"
                    : "bg-slate-100 border border-slate-200/60",
              )}
            />
          );
        })}
      </div>

      <div className="flex items-center justify-between text-xs pt-0.5">
        <span className="font-semibold text-slate-700">
          {reached !== null
            ? t("assessments:adaptive.profile.stageProgress", {
                current: reached + 1,
                total: 7,
                level: level ?? "",
              })
            : t("assessments:adaptive.profile.notMeasured")}
        </span>
        {reached !== null && reached < 6 && (
          <span className="text-slate-400 font-medium text-[11px]">
            {t("assessments:adaptive.profile.nextMilestone")}:{" "}
            <strong className="text-brand-700 font-bold">
              {CEFR_LEVELS[reached + 1]}
            </strong>
          </span>
        )}
      </div>
    </div>
  );
}
