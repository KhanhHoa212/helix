import { CEFR_LEVELS, levelIndex } from "../proficiencyModel";
import { cn } from "@/shared/utils/cn";

/**
 * One row of the level scale: seven steps from PreA1 to C2, filled up to the level. A level that is not measured leaves
 * every step empty. The steps carry their own labels, so nothing depends on colour alone.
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
  return (
    <div
      role="img"
      aria-label={label}
      data-level-track={level ?? "none"}
      className="grid grid-cols-7 gap-0.5 overflow-hidden rounded-lg"
    >
      {CEFR_LEVELS.map((step, index) => {
        const filled = reached !== null && index <= reached;
        const current = reached === index;
        return (
          <span
            key={step}
            aria-hidden
            className={cn(
              "flex h-7 items-center justify-center text-[10px] font-semibold",
              filled
                ? emphasis
                  ? "bg-brand-700 text-white"
                  : "bg-brand-600 text-white"
                : "bg-slate-100 text-slate-500",
              current && "ring-2 ring-inset ring-brand-950/40",
            )}
          >
            {step}
          </span>
        );
      })}
    </div>
  );
}
