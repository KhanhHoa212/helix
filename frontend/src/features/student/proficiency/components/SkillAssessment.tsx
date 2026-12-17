import { useState } from "react";
import {
  BarChart3,
  CheckCircle2,
  ChevronDown,
  Flag,
  Wrench,
} from "lucide-react";
import { useTranslation } from "@/shared/i18n";
import { cn } from "@/shared/utils/cn";
import type {
  ProficiencySkillAssessment,
  ProficiencySkillBasis,
  SkillVerdict,
} from "../api/proficiencySummaryApi";

const VERDICT_STYLE: Record<SkillVerdict, { dot: string; text: string }> = {
  Strong: { dot: "bg-emerald-500", text: "text-emerald-700" },
  OnTrack: { dot: "bg-brand-600", text: "text-brand-700" },
  NeedsWork: { dot: "bg-amber-500", text: "text-amber-700" },
  NotEnoughEvidence: { dot: "bg-line", text: "text-ink-subtle" },
};

/** Clean dot + label indicator. */
export function VerdictBadge({ verdict }: { verdict: SkillVerdict }) {
  const { t } = useTranslation();
  const style = VERDICT_STYLE[verdict];
  return (
    <span
      data-skill-verdict={verdict}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium",
        style.text,
      )}
    >
      <span
        className={cn("size-1.5 shrink-0 rounded-full", style.dot)}
        aria-hidden
      />
      <span>{t(`assessments:adaptive.profile.review.verdict.${verdict}`)}</span>
    </span>
  );
}

/**
 * Strips an explicit repeated heading intro (e.g. "<label>:", "<label> is", "<label> la", "<label> cua ban la")
 * without ever clipping a real clause into an awkward fragment.
 */
function cleanGoalText(raw: string, label: string): string {
  const trimmed = raw.trim();
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = trimmed.replace(
    new RegExp(
      `^${escaped}(?:\\s*:\\s*|\\s+(?:is|l\\u00e0|c\\u1ee7a\\s+b\\u1ea1n\\s+l\\u00e0)\\s+)`,
      "i",
    ),
    "",
  );
  if (!stripped || stripped === trimmed) return trimmed;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}

/**
 * Clean, scannable 3-item coaching list for the selected skill:
 * Shows each short paragraph in full (no artificial 2-line clamp or redundant "Read more" footer).
 */
export function SkillAssessment({
  assessment,
  basis,
  writing,
}: {
  assessment?: ProficiencySkillAssessment;
  basis?: ProficiencySkillBasis;
  writing: boolean;
}) {
  const { t } = useTranslation();

  if (!assessment && writing)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.profile.summary.writing")}
        className="h-28 animate-pulse rounded-xl bg-surface-muted"
      />
    );
  if (!assessment) return null;

  const nextGoalLabel = t("assessments:adaptive.profile.review.nextGoal");

  return (
    <div
      data-skill-assessment={basis?.skill}
      className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface-muted/25"
    >
      {assessment.canDo && (
        <div className="flex items-start gap-3 px-4 py-3">
          <CheckCircle2
            size={15}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-emerald-600"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-ink">
              {t("assessments:adaptive.profile.review.canDo")}
            </p>
            <p className="text-[13px] leading-relaxed text-ink-muted">
              {assessment.canDo}
            </p>
          </div>
        </div>
      )}

      {assessment.workOn && (
        <div className="flex items-start gap-3 px-4 py-3">
          <Wrench
            size={15}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-amber-600"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-ink">
              {t("assessments:adaptive.profile.review.workOn")}
            </p>
            <p className="text-[13px] leading-relaxed text-ink-muted">
              {assessment.workOn}
            </p>
          </div>
        </div>
      )}

      {assessment.nextGoal && (
        <div className="flex items-start gap-3 px-4 py-3">
          <Flag
            size={15}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-brand-600"
            aria-hidden
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold text-ink">{nextGoalLabel}</p>
            <p className="text-[13px] leading-relaxed text-ink-muted">
              {cleanGoalText(assessment.nextGoal, nextGoalLabel)}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Collapsible technical breakdown of what a skill's assessment rests on:
 * CEFR accuracy bars + strong/weak topic chips, folded by default to keep the screen calm.
 */
export function SkillBasisPanel({
  basis,
  currentLevel,
  defaultOpen = true,
  open: controlledOpen,
  onToggle,
}: {
  basis?: ProficiencySkillBasis;
  currentLevel?: string | null;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: () => void;
}) {
  const { t } = useTranslation();
  const [internalOpen, setInternalOpen] = useState(defaultOpen);
  const open = controlledOpen ?? internalOpen;
  const toggle = onToggle ?? (() => setInternalOpen((prev) => !prev));

  const bands = basis?.bands ?? [];
  const strongTopics = basis?.strongTopics ?? [];
  const weakTopics = basis?.weakTopics ?? [];
  if (!bands.length && !strongTopics.length && !weakTopics.length) return null;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface-muted/35">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full cursor-pointer items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-ink transition-colors hover:bg-surface-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <span className="flex min-w-0 items-center gap-2">
          <BarChart3
            size={14}
            strokeWidth={1.75}
            className="shrink-0 text-ink-subtle"
            aria-hidden
          />
          <span className="truncate">
            {t("assessments:adaptive.profile.review.basisTitle")}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          {!open && (
            <span className="hidden text-[11px] font-medium text-ink-subtle sm:inline">
              {t("assessments:adaptive.profile.review.basisCollapsedHint")}
            </span>
          )}
          <ChevronDown
            size={14}
            strokeWidth={1.75}
            className={cn(
              "shrink-0 text-ink-subtle transition-transform duration-150",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-line px-4 py-3.5">
          {bands.length > 0 && (
            <ul className="space-y-2.5">
              {bands.map((band) => {
                const ratio =
                  band.total > 0
                    ? Math.round((band.correct / band.total) * 100)
                    : 0;
                const barTone =
                  ratio >= 75
                    ? "bg-emerald-500"
                    : ratio >= 40
                      ? "bg-brand-600"
                      : "bg-amber-500";
                const isCurrent = currentLevel === band.level;
                return (
                  <li
                    key={band.level}
                    aria-label={t("assessments:adaptive.profile.review.band", {
                      level: band.level,
                      correct: band.correct,
                      total: band.total,
                    })}
                    className="flex items-center gap-3 text-xs"
                  >
                    <span
                      className={cn(
                        "w-10 shrink-0 tabular-nums",
                        isCurrent
                          ? "font-semibold text-brand-700"
                          : "font-medium text-ink-muted",
                      )}
                    >
                      {band.level}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-muted">
                      <div
                        className={cn(
                          "h-full rounded-full transition-[width] duration-300 ease-out",
                          barTone,
                        )}
                        style={{
                          width: `${Math.min(100, Math.max(ratio, band.correct > 0 ? 6 : 0))}%`,
                        }}
                      />
                    </div>
                    <span className="w-10 shrink-0 text-right font-medium text-ink-muted tabular-nums">
                      {band.correct}/{band.total}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {(strongTopics.length > 0 || weakTopics.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3">
              {strongTopics.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-ink-muted">
                    {t("assessments:adaptive.profile.review.strongTopicsLabel")}
                    :
                  </span>
                  {strongTopics.map((topic) => (
                    <span
                      key={topic}
                      className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}

              {weakTopics.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-ink-muted">
                    {t("assessments:adaptive.profile.review.weakTopicsLabel")}:
                  </span>
                  {weakTopics.map((topic) => (
                    <span
                      key={topic}
                      className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800"
                    >
                      {topic}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
