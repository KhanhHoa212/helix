import { CEFR_LEVELS, levelIndex } from "../proficiencyModel";
import { cn } from "@/shared/utils/cn";

/**
 * One row of the level scale: seven steps from PreA1 to C2.
 * Consistent pinpoint indicator: only highlights the exact current level,
 * keeping other steps neutral with high-contrast, easily legible text.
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
  const reached = levelIndex(level);

  if (emphasis) {
    return (
      <div
        role="img"
        aria-label={label}
        data-level-track={level ?? "none"}
        className="rounded-xl border border-slate-200/90 bg-slate-50/90 p-1 sm:p-1.5 shadow-2xs"
      >
        <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
          {CEFR_LEVELS.map((step, index) => {
            const current = reached === index;
            return (
              <div
                key={step}
                aria-hidden
                className={cn(
                  "relative flex h-8 sm:h-9 items-center justify-center rounded-lg text-[11px] sm:text-xs font-bold transition-all select-none",
                  current
                    ? "bg-brand-700 text-white font-extrabold ring-2 ring-brand-500 shadow-sm scale-[1.03] z-10"
                    : "bg-white text-slate-700 border border-slate-200/80 shadow-2xs",
                )}
              >
                <span>{step}</span>
                {current && (
                  <span className="absolute -top-1 -right-1 size-2 rounded-full bg-emerald-400 ring-2 ring-white" />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={label}
      data-level-track={level ?? "none"}
      className="rounded-lg border border-slate-200/80 bg-slate-50/80 p-0.5 sm:p-1 shadow-2xs"
    >
      <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
        {CEFR_LEVELS.map((step, index) => {
          const current = reached === index;
          return (
            <span
              key={step}
              aria-hidden
              className={cn(
                "flex h-6 sm:h-6.5 items-center justify-center rounded-md text-[10px] font-bold transition-all select-none",
                current
                  ? "bg-brand-700 text-white font-extrabold ring-1.5 ring-brand-500 shadow-xs z-10"
                  : "bg-white text-slate-700 border border-slate-200/70",
              )}
            >
              {step}
            </span>
          );
        })}
      </div>
    </div>
  );
}
