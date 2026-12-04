import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type { SelfStudySkillState } from "@/features/student/self-study/types";
import { CEFR_LEVELS, type SkillRow } from "../proficiencyModel";

const LEVEL_RANK = new Map<string, number>(
  CEFR_LEVELS.map((level, index) => [level, index + 1]),
);

function levelToStep(level?: string | null): number {
  if (!level) return 0;
  return LEVEL_RANK.get(level) ?? 0;
}

function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  index: number,
  total: number,
) {
  const angle = -Math.PI / 2 + (2 * Math.PI * index) / total;
  return {
    x: cx + radius * Math.cos(angle),
    y: cy + radius * Math.sin(angle),
  };
}

function polygonPoints(
  cx: number,
  cy: number,
  radii: number[],
  total: number,
): string {
  return radii
    .map((r, i) => {
      const pt = polarPoint(cx, cy, r, i, total);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(" ");
}

export interface SkillRadarChartProps {
  /** All 7 skill rows in display order. */
  rows: SkillRow[];
  /** Optional self-study states so skills practising above their assessed level show an outer dashed target ring. */
  selfStudySkills?: SelfStudySkillState[];
  /** Currently inspected skill in the matrix below. */
  selectedSkill?: string | null;
  /** Clicking any skill axis/vertex jumps to that skill in the matrix below. */
  onSelectSkill?: (skill: string) => void;
  /** "ocean" renders luminous strokes/labels for dark ocean banners; "light" renders on white cards. */
  tone?: "ocean" | "light";
  /** "large" fills the dedicated Radar tab cleanly with ring level markers and zero outer box clutter. */
  size?: "compact" | "large";
  className?: string;
}

/**
 * Interactive 7-axis CEFR proficiency radar chart (PreA1 = 1 … C2 = 7).
 * Plots measured levels as a filled shape, higher self-study practice levels as a dashed outer marker,
 * and unmeasured skills as open vertices ready to unlock — 100% derived from server data.
 */
export function SkillRadarChart({
  rows,
  selfStudySkills,
  selectedSkill,
  onSelectSkill,
  tone = "ocean",
  size = "compact",
  className,
}: SkillRadarChartProps) {
  const { t } = useTranslation();
  if (rows.length < 3) return null;

  const selfStudyBySkill = new Map(
    (selfStudySkills ?? []).map((s) => [s.skill as string, s]),
  );

  const count = rows.length;
  const isLarge = size === "large";
  const vw = isLarge ? 420 : 320;
  const vh = isLarge ? 330 : 256;
  const cx = vw / 2;
  const cy = isLarge ? 166 : 128;
  const maxR = isLarge ? 116 : 82;
  const minR = isLarge ? 18 : 14;
  const labelOffset = isLarge ? 28 : 24;
  const stepToR = (step: number) =>
    step <= 0 ? minR : minR + ((maxR - minR) * step) / CEFR_LEVELS.length;

  const measuredRadii = rows.map((row) => stepToR(levelToStep(row.level)));
  const practiceRadii = rows.map((row) => {
    const measured = levelToStep(row.level);
    const ss = selfStudyBySkill.get(row.skill);
    const practice = ss?.available ? levelToStep(ss.practiceLevel) : 0;
    return stepToR(Math.max(measured, practice));
  });

  const hasMeasured = rows.some((row) => levelToStep(row.level) > 0);
  const hasPracticeBoost = rows.some((row) => {
    const measured = levelToStep(row.level);
    const ss = selfStudyBySkill.get(row.skill);
    const practice = ss?.available ? levelToStep(ss.practiceLevel) : 0;
    return practice > measured;
  });

  const isOcean = tone === "ocean";
  const ringGuides: { step: number; label: string }[] = [
    { step: 2, label: "A1" },
    { step: 4, label: "B1" },
    { step: 6, label: "C1" },
    { step: 7, label: "C2" },
  ];

  return (
    <div
      data-skill-radar
      className={cn(
        "flex flex-col items-center gap-2.5",
        isLarge
          ? "p-1"
          : isOcean
            ? "rounded-2xl bg-white/[0.07] border border-white/15 p-3 backdrop-blur-xs"
            : "rounded-2xl bg-slate-50/75 border border-slate-200/70 p-3",
        className,
      )}
    >
      <div className="flex w-full items-center justify-between gap-2 px-1">
        <span
          className={cn(
            "text-[11px] font-bold uppercase tracking-wider",
            isOcean ? "text-sky-200" : "text-brand-700",
          )}
        >
          {t("assessments:adaptive.profile.radar.title")}
        </span>
        {onSelectSkill && (
          <span
            className={cn(
              "text-[11px] font-medium",
              isOcean ? "text-sky-100/75" : "text-slate-400",
            )}
          >
            {t("assessments:adaptive.profile.radar.clickHint")}
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${vw} ${vh}`}
        role="img"
        aria-label={t("assessments:adaptive.profile.radar.ariaLabel")}
        className={cn(
          "w-full h-auto select-none overflow-visible",
          isLarge ? "max-w-[470px]" : "max-w-[310px]",
        )}
      >
        {/* Concentric CEFR heptagon guides */}
        {ringGuides.map(({ step, label }) => {
          const r = stepToR(step);
          const bisectorAngle = -Math.PI / 2 - Math.PI / count;
          const midR = r * Math.cos(Math.PI / count);
          const labelX = cx + midR * Math.cos(bisectorAngle);
          const labelY = cy + midR * Math.sin(bisectorAngle);
          return (
            <g key={step}>
              <polygon
                points={polygonPoints(
                  cx,
                  cy,
                  Array.from({ length: count }, () => r),
                  count,
                )}
                fill="none"
                stroke={
                  isOcean
                    ? "rgba(186, 230, 253, 0.22)"
                    : "rgba(148, 163, 184, 0.34)"
                }
                strokeWidth={step === 7 ? 1.25 : 1}
                strokeDasharray={step === 7 ? undefined : "3 3"}
              />
              {isLarge && (
                <text
                  x={labelX}
                  y={labelY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  stroke={isOcean ? "#0c4a7a" : "var(--surface)"}
                  strokeWidth={3.5}
                  paintOrder="stroke"
                  className={cn(
                    "text-[9px] font-semibold tabular-nums",
                    isOcean ? "fill-sky-200/70" : "fill-slate-400",
                  )}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}

        {/* Axis spokes */}
        {rows.map((row, index) => {
          const end = polarPoint(cx, cy, maxR, index, count);
          return (
            <line
              key={`spoke-${row.skill}`}
              x1={cx}
              y1={cy}
              x2={end.x}
              y2={end.y}
              stroke={
                isOcean
                  ? "rgba(186, 230, 253, 0.18)"
                  : "rgba(148, 163, 184, 0.3)"
              }
              strokeWidth={1}
            />
          );
        })}

        {/* Practice level outer dashed shape (when self-study exceeds assessed baseline) */}
        {hasPracticeBoost && (
          <polygon
            points={polygonPoints(cx, cy, practiceRadii, count)}
            fill={
              isOcean ? "rgba(251, 191, 36, 0.10)" : "rgba(245, 158, 11, 0.12)"
            }
            stroke={isOcean ? "#fbbf24" : "#d97706"}
            strokeWidth={isLarge ? 2 : 1.75}
            strokeDasharray="4 3"
          />
        )}

        {/* Measured proficiency polygon */}
        {hasMeasured && (
          <polygon
            points={polygonPoints(cx, cy, measuredRadii, count)}
            fill={
              isOcean ? "rgba(56, 189, 248, 0.30)" : "rgba(2, 132, 199, 0.18)"
            }
            stroke={isOcean ? "#7dd3fc" : "#0284c7"}
            strokeWidth={isLarge ? 2.5 : 2.25}
            strokeLinejoin="round"
          />
        )}

        {/* Interactive skill vertices & labels */}
        {rows.map((row, index) => {
          const measuredStep = levelToStep(row.level);
          const ss = selfStudyBySkill.get(row.skill);
          const practiceStep = ss?.available
            ? levelToStep(ss.practiceLevel)
            : 0;
          const pt = polarPoint(cx, cy, stepToR(measuredStep), index, count);
          const practicePt =
            practiceStep > measuredStep
              ? polarPoint(cx, cy, stepToR(practiceStep), index, count)
              : null;
          const labelPt = polarPoint(cx, cy, maxR + labelOffset, index, count);
          const isSelected = selectedSkill === row.skill;
          const name = t(
            `assessments:adaptive.profile.skillNames.${row.skill}`,
            {
              defaultValue: row.skill,
            },
          );
          const anchor =
            Math.abs(labelPt.x - cx) < 12
              ? "middle"
              : labelPt.x < cx
                ? "end"
                : "start";

          return (
            <g
              key={row.skill}
              role={onSelectSkill ? "button" : undefined}
              tabIndex={onSelectSkill ? 0 : undefined}
              aria-label={
                row.level
                  ? `${name}: ${row.level}`
                  : `${name}: ${t("assessments:adaptive.profile.radar.unmeasured")}`
              }
              onClick={
                onSelectSkill ? () => onSelectSkill(row.skill) : undefined
              }
              onKeyDown={
                onSelectSkill
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectSkill(row.skill);
                      }
                    }
                  : undefined
              }
              className={cn(
                onSelectSkill && "cursor-pointer focus:outline-none group",
              )}
            >
              {/* Practice boost outer dot */}
              {practicePt && (
                <circle
                  cx={practicePt.x}
                  cy={practicePt.y}
                  r={isLarge ? 4.5 : 3.5}
                  fill={isOcean ? "#fbbf24" : "#f59e0b"}
                  stroke={isOcean ? "#082e4f" : "var(--surface)"}
                  strokeWidth={1.75}
                />
              )}

              {/* Measured vertex or hollow unmeasured vertex */}
              {measuredStep > 0 ? (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? (isLarge ? 6.5 : 5.5) : isLarge ? 5 : 4.25}
                  fill={
                    isSelected
                      ? "var(--surface)"
                      : isOcean
                        ? "#38bdf8"
                        : "var(--blue-500)"
                  }
                  stroke={
                    isSelected && !isOcean
                      ? "var(--blue-500)"
                      : isOcean
                        ? "#082e4f"
                        : "var(--surface)"
                  }
                  strokeWidth={isSelected ? 2.5 : 1.75}
                />
              ) : (
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isLarge ? 4 : 3.25}
                  fill={isOcean ? "#0c4a7a" : "var(--surface)"}
                  stroke={
                    isOcean
                      ? "rgba(186, 230, 253, 0.55)"
                      : "rgba(148, 163, 184, 0.7)"
                  }
                  strokeWidth={1.5}
                  strokeDasharray="2 2"
                />
              )}

              {/* Skill axis label + CEFR badge */}
              <text
                x={labelPt.x}
                y={labelPt.y}
                textAnchor={anchor}
                dominantBaseline="middle"
                className={cn(
                  isLarge ? "text-[11.5px]" : "text-[10.5px]",
                  "transition-colors",
                  isSelected
                    ? isOcean
                      ? "fill-white font-extrabold"
                      : "fill-brand-700 font-extrabold"
                    : measuredStep > 0
                      ? isOcean
                        ? "fill-sky-50 font-semibold group-hover:fill-white"
                        : "fill-slate-800 font-semibold group-hover:fill-brand-700"
                      : isOcean
                        ? "fill-sky-200/70 font-medium group-hover:fill-sky-100"
                        : "fill-slate-400 font-medium group-hover:fill-slate-700",
                )}
              >
                {name}
                {row.level ? ` · ${row.level}` : ""}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Compact visual legend */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-medium",
          isOcean ? "text-sky-100/85" : "text-slate-500",
        )}
      >
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              "size-2.5 rounded-full",
              isOcean ? "bg-sky-300" : "bg-brand-600",
            )}
            aria-hidden
          />
          {t("assessments:adaptive.profile.radar.measured")}
        </span>
        {hasPracticeBoost && (
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-2.5 rounded-full border border-dashed border-amber-500 bg-amber-400/40"
              aria-hidden
            />
            {t("assessments:adaptive.profile.radar.practising")}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              "size-2.5 rounded-full border border-dashed",
              isOcean ? "border-sky-200/70" : "border-slate-400",
            )}
            aria-hidden
          />
          {t("assessments:adaptive.profile.radar.unmeasured")}
        </span>
      </div>
    </div>
  );
}
