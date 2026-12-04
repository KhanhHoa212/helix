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
  OnTrack: { dot: "bg-brand-500", text: "text-brand-700" },
  NeedsWork: { dot: "bg-amber-500", text: "text-amber-700" },
  NotEnoughEvidence: { dot: "bg-slate-300", text: "text-slate-500" },
};

/** Clean dot + label indicator (eliminates stacked double-pill clutter next to CEFR badges). */
export function VerdictBadge({ verdict }: { verdict: SkillVerdict }) {
  const { t } = useTranslation();
  const style = VERDICT_STYLE[verdict];
  return (
    <span
      data-skill-verdict={verdict}
      className={cn(
        "inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap",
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
 * Tutor assessment for the currently selected skill in the Detail Inspector:
 * Single clean editorial surface — "Next goal" leads in a soft tinted header,
 * followed by 2 borderless divided columns for "You can" and "To work on".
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
  const [showFull, setShowFull] = useState(false);

  if (!assessment && writing)
    return (
      <div
        role="status"
        aria-label={t("assessments:adaptive.profile.summary.writing")}
        className="h-28 animate-pulse rounded-xl bg-slate-100"
      />
    );
  if (!assessment) return null;

  const isLong =
    (assessment.canDo?.length ?? 0) > 140 ||
    (assessment.workOn?.length ?? 0) > 140;

  return (
    <div
      data-skill-assessment={basis?.skill}
      className="overflow-hidden rounded-xl border border-slate-200/75 bg-slate-50/45"
    >
      {/* Top highlight row: actionable next goal leads first */}
      {assessment.nextGoal && (
        <div className="flex items-start gap-2 border-b border-slate-200/65 bg-sky-50/55 px-4 py-3 text-[13px] leading-5">
          <Flag
            size={14}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0 text-brand-600"
            aria-hidden
          />
          <p className="min-w-0 text-slate-700">
            <span className="font-semibold text-slate-900">
              {t("assessments:adaptive.profile.review.nextGoal")}:
            </span>{" "}
            {assessment.nextGoal}
          </p>
        </div>
      )}

      {/* Clean 2-column editorial body (single hairline divider, zero competing colored accent bars) */}
      <div className="grid divide-y divide-slate-200/65 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="p-4 space-y-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <CheckCircle2
              size={14}
              strokeWidth={1.75}
              className="shrink-0 text-emerald-600"
              aria-hidden
            />
            <span>{t("assessments:adaptive.profile.review.canDo")}</span>
          </p>
          <p
            className={cn(
              "text-[13px] leading-5 text-slate-600",
              isLong && !showFull && "line-clamp-3",
            )}
          >
            {assessment.canDo}
          </p>
        </div>

        <div className="p-4 space-y-1">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
            <Wrench
              size={14}
              strokeWidth={1.75}
              className="shrink-0 text-amber-600"
              aria-hidden
            />
            <span>{t("assessments:adaptive.profile.review.workOn")}</span>
          </p>
          <p
            className={cn(
              "text-[13px] leading-5 text-slate-600",
              isLong && !showFull && "line-clamp-3",
            )}
          >
            {assessment.workOn}
          </p>
        </div>
      </div>

      {isLong && (
        <div className="flex justify-end border-t border-slate-200/50 bg-white/60 px-4 py-1.5">
          <button
            type="button"
            onClick={() => setShowFull((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900 transition-colors"
          >
            <span>
              {showFull
                ? t("assessments:adaptive.profile.review.readLess")
                : t("assessments:adaptive.profile.review.readMore")}
            </span>
            <ChevronDown
              size={13}
              strokeWidth={2}
              className={cn(
                "transition-transform duration-150",
                showFull && "rotate-180",
              )}
              aria-hidden
            />
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Visual breakdown of what a skill's assessment rests on: de-boxed collapsible quiet surface
 * with full-width CEFR accuracy bars and a clean horizontal topic-chips strip underneath.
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
    <div className="rounded-xl bg-slate-50/70 overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={toggle}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-slate-700 hover:bg-slate-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/35"
      >
        <span className="flex items-center gap-2 min-w-0">
          <BarChart3
            size={14}
            strokeWidth={1.75}
            className="shrink-0 text-slate-400"
            aria-hidden
          />
          <span className="truncate">
            {t("assessments:adaptive.profile.review.basisTitle")}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {!open && (
            <span className="hidden sm:inline text-[11px] font-medium text-slate-400">
              {t("assessments:adaptive.profile.review.basisCollapsedHint")}
            </span>
          )}
          <ChevronDown
            size={14}
            strokeWidth={1.75}
            className={cn(
              "shrink-0 text-slate-400 transition-transform duration-150",
              open && "rotate-180",
            )}
            aria-hidden
          />
        </span>
      </button>

      {open && (
        <div className="border-t border-slate-200/60 px-4 py-3.5 space-y-3">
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
                      ? "bg-brand-500"
                      : "bg-amber-400";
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
                          : "font-medium text-slate-500",
                      )}
                    >
                      {band.level}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200/75">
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
                    <span className="w-10 shrink-0 text-right font-medium tabular-nums text-slate-500">
                      {band.correct}/{band.total}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}

          {(strongTopics.length > 0 || weakTopics.length > 0) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-200/60 pt-3">
              {strongTopics.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-medium text-slate-500">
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
                  <span className="text-xs font-medium text-slate-500">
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
