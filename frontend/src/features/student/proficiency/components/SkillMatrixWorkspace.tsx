import { useState } from "react";
import {
  ArrowRight,
  Award,
  BookText,
  ChevronRight,
  Clock,
  Compass,
  MessageSquare,
  ShieldCheck,
  Target,
  TrendingUp,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import type {
  SelfStudySkill,
  SelfStudySkillState,
} from "@/features/student/self-study/types";
import { computeLevelProgressVisual } from "@/features/student/self-study/levelProgressVisual";
import {
  confidenceStep,
  SKILL_PRACTICE_ROUTE,
  type SkillRow,
} from "../proficiencyModel";
import { SkillLevelTrack } from "./SkillLevelTrack";
import {
  SkillAssessment,
  SkillBasisPanel,
  VerdictBadge,
} from "./SkillAssessment";
import { SKILL_VISUALS } from "./skillVisuals";
import type {
  ProficiencySkillAssessment,
  ProficiencySkillBasis,
} from "../api/proficiencySummaryApi";

const DEFAULT_SKILL_VISUAL = {
  icon: BookText,
  iconBg: "bg-surface-muted",
  iconColor: "text-ink-muted",
};

const STATE_STYLE: Record<SkillRow["state"], { dot: string; text: string }> = {
  measured: { dot: "bg-brand-600", text: "text-brand-700" },
  holding: { dot: "bg-amber-500", text: "text-amber-700" },
  gathering: { dot: "bg-sky-500", text: "text-sky-700" },
  unmeasured: { dot: "bg-line", text: "text-ink-subtle" },
};

const PRACTICE_LABEL_KEYS = {
  Grammar: "assessments:adaptive.profile.practiceGrammar",
  Vocabulary: "assessments:adaptive.profile.practiceVocabulary",
  Reading: "assessments:adaptive.profile.practiceReading",
  Listening: "assessments:adaptive.profile.practiceListening",
  Speaking: "assessments:adaptive.profile.practiceSpeaking",
  Pronunciation: "assessments:adaptive.profile.practicePronunciation",
  Writing: "assessments:adaptive.profile.practiceWriting",
} as const;

/**
 * Tier 2 — Unified 6-Skill Horizontal CEFR Bar Comparison & Focused Inspector:
 * Replaces the squished radar + duplicated skill cards with ONE aligned 7-band CEFR bar table
 * (`PreA1 → C2`) on the left so students aged 12–17 spot strengths & gaps in 0.5 seconds,
 * paired with a concise, de-duplicated coaching panel on the right.
 */
export function SkillMatrixWorkspace({
  measuredRows,
  otherRows,
  reviewSkills,
  reviewBasis,
  writing,
  selfStudySkills,
  startingSkill,
  onStartPractice,
  selectedSkill: controlledSkill,
  onSelectSkill,
}: {
  measuredRows: SkillRow[];
  otherRows: SkillRow[];
  reviewSkills: ProficiencySkillAssessment[];
  reviewBasis: ProficiencySkillBasis[];
  writing: boolean;
  selfStudySkills?: SelfStudySkillState[];
  startingSkill?: SelfStudySkill | null;
  onStartPractice?: (skill: SelfStudySkill) => void;
  selectedSkill?: string;
  onSelectSkill?: (skill: string) => void;
}) {
  const { t } = useTranslation();
  const allRows = [...measuredRows, ...otherRows];
  const selfStudyBySkill = new Map(
    (selfStudySkills ?? []).map((entry) => [entry.skill as string, entry]),
  );

  // Default to the first priority measured skill, else first measured skill, else first skill overall.
  const defaultSkill =
    measuredRows.find(
      (r) =>
        reviewBasis.find((b) => b.skill === r.skill)?.verdict === "NeedsWork",
    )?.skill ??
    measuredRows[0]?.skill ??
    allRows[0]?.skill ??
    "";

  const [internalSkill, setInternalSkill] = useState<string>("");
  const activeSkillKey = controlledSkill ?? internalSkill;
  const selectSkill = (skill: string) => {
    setInternalSkill(skill);
    onSelectSkill?.(skill);
  };
  const activeRow =
    allRows.find((r) => r.skill === activeSkillKey) ??
    allRows.find((r) => r.skill === defaultSkill) ??
    allRows[0];

  if (!activeRow) return null;

  const skillName = (skill: string) =>
    t(`assessments:adaptive.profile.skillNames.${skill}`, {
      defaultValue: skill,
    });

  const activeTheme = SKILL_VISUALS[activeRow.skill] ?? DEFAULT_SKILL_VISUAL;
  const ActiveIcon = activeTheme.icon;
  const activeName = skillName(activeRow.skill);
  const activeAssessment = reviewSkills.find(
    (a) => a.skill === activeRow.skill,
  );
  const activeBasis = reviewBasis.find((b) => b.skill === activeRow.skill);
  const activeSource = activeRow.source
    ? t(`assessments:adaptive.profile.sources.${activeRow.source}`, {
        defaultValue: activeRow.source,
      })
    : null;
  const activePracticeTo =
    activeRow.skill === "Writing"
      ? "/student/courses"
      : (SKILL_PRACTICE_ROUTE[activeRow.skill] ?? "/student/learning");
  const activePracticeLabelKey =
    activeRow.skill in PRACTICE_LABEL_KEYS
      ? PRACTICE_LABEL_KEYS[activeRow.skill as keyof typeof PRACTICE_LABEL_KEYS]
      : undefined;

  const assessedCount = allRows.filter(
    (r) => r.state === "measured" || r.state === "holding",
  ).length;
  const remainingCount = Math.max(0, allRows.length - assessedCount);

  const renderComparisonRow = (row: SkillRow) => {
    const theme = SKILL_VISUALS[row.skill] ?? DEFAULT_SKILL_VISUAL;
    const Icon = theme.icon;
    const name = skillName(row.skill);
    const basis = reviewBasis.find((b) => b.skill === row.skill);
    const isSelected = activeRow.skill === row.skill;
    const hasLevel = Boolean(row.level && row.state !== "gathering");
    const rowTrackLabel = row.level
      ? t("assessments:adaptive.profile.trackLabel", {
          skill: name,
          level: row.level,
        })
      : t("assessments:adaptive.profile.trackLabelNone", { skill: name });

    const barTone: "brand" | "emerald" | "amber" =
      row.state === "holding" || basis?.verdict === "NeedsWork"
        ? "amber"
        : basis?.verdict === "Strong"
          ? "emerald"
          : "brand";

    return (
      <button
        key={row.skill}
        type="button"
        aria-current={isSelected ? "true" : undefined}
        data-skill-card={row.skill}
        data-skill-state={row.state}
        onClick={() => selectSkill(row.skill)}
        className={cn(
          "group flex w-full cursor-pointer flex-col gap-2 border-l-[3px] px-4 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          isSelected
            ? "border-l-brand-600 bg-surface-muted/55"
            : "border-l-transparent bg-surface hover:bg-surface-muted/35",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-lg",
                theme.iconBg,
                theme.iconColor,
              )}
            >
              <Icon size={14} strokeWidth={1.75} aria-hidden />
            </span>
            <span
              className={cn(
                "truncate text-[13px]",
                isSelected ? "font-bold text-ink" : "font-semibold text-ink",
              )}
            >
              {name}
            </span>
            {row.state === "measured" && basis ? (
              <VerdictBadge verdict={basis.verdict} />
            ) : (
              <span
                className={cn(
                  "inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium",
                  STATE_STYLE[row.state].text,
                )}
              >
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    STATE_STYLE[row.state].dot,
                  )}
                  aria-hidden
                />
                <span>
                  {t(`assessments:adaptive.profile.state.${row.state}`)}
                </span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasLevel ? (
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums",
                  barTone === "amber"
                    ? "bg-amber-600"
                    : barTone === "emerald"
                      ? "bg-emerald-600"
                      : "bg-brand-600",
                )}
              >
                {row.level}
              </span>
            ) : (
              <span className="text-xs font-medium text-ink-subtle">—</span>
            )}
            <ChevronRight
              size={14}
              strokeWidth={1.75}
              className={cn(
                "transition-transform",
                isSelected
                  ? "translate-x-0.5 text-brand-600"
                  : "text-ink-subtle group-hover:text-ink",
              )}
              aria-hidden
            />
          </div>
        </div>

        {/* Aligned 7-band CEFR horizontal bar (PreA1 → C2) */}
        <SkillLevelTrack
          level={hasLevel ? row.level : null}
          label={rowTrackLabel}
          compact
          tone={barTone}
        />
      </button>
    );
  };

  // Show a compact 1-line self-study progress strip ONLY when the student has active progress (>0) or needs retake.
  const activeSelfStudy = selfStudyBySkill.get(activeRow.skill);
  const selfStudyVisual =
    activeSelfStudy?.available && activeSelfStudy.levelProgress
      ? computeLevelProgressVisual(activeSelfStudy.levelProgress)
      : null;
  const showCompactPractice = Boolean(
    activeSelfStudy?.available &&
      activeSelfStudy.levelProgress &&
      selfStudyVisual &&
      (activeSelfStudy.levelProgress.answered > 0 ||
        activeSelfStudy.practiceLevel !== activeRow.level ||
        activeSelfStudy.levelProgress.readyForPlacementRetake),
  );

  return (
    <section aria-labelledby="proficiency-skills" className="space-y-3.5">
      {/* Section Heading */}
      <div className="flex flex-wrap items-baseline gap-2">
        <h2
          id="proficiency-skills"
          className="text-lg font-bold tracking-tight text-ink sm:text-xl"
        >
          {t("assessments:adaptive.profile.matrixTitle")}
        </h2>
        <span className="text-xs font-medium text-ink-muted tabular-nums">
          ·{" "}
          {t("assessments:adaptive.profile.measuredSkillsCount", {
            measured: assessedCount,
            total: allRows.length,
          })}
        </span>
      </div>

      {/* Unified 5/7 Split: Horizontal 6-Skill CEFR Bar Table (left) + Concise Skill Detail (right) */}
      <div className="grid items-start gap-5 lg:grid-cols-12">
        {/* Left: 6-Skill Horizontal CEFR Comparison List */}
        <div
          data-skill-comparison
          className="overflow-hidden rounded-2xl border border-line bg-surface lg:col-span-5"
        >
          <div className="divide-y divide-line">
            {measuredRows.map((row) => renderComparisonRow(row))}
            {otherRows.length > 0 && (
              <div data-other-skills className="divide-y divide-line">
                {otherRows.map((row) => renderComparisonRow(row))}
              </div>
            )}
          </div>

          {/* Quiet 1-line coverage footer */}
          <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-muted/30 px-4 py-2.5 text-[11px] text-ink-muted">
            <span className="truncate">
              {remainingCount > 0
                ? t("assessments:adaptive.profile.matrixCoverageHint", {
                    count: remainingCount,
                  })
                : t("assessments:adaptive.profile.matrixCoverageComplete")}
            </span>
            <span className="shrink-0 font-semibold text-ink tabular-nums">
              {assessedCount}/{allRows.length}
            </span>
          </div>
        </div>

        {/* Right: Concise, De-duplicated Skill Inspector */}
        <article
          key={activeRow.skill}
          data-skill-detail={activeRow.skill}
          className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6 lg:col-span-7"
        >
          {/* Detail Header + 1-line Evidence Meta (no redundant second level box) */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-4">
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-xl",
                  activeTheme.iconBg,
                  activeTheme.iconColor,
                )}
              >
                <ActiveIcon size={18} strokeWidth={1.75} aria-hidden />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-bold tracking-tight text-ink sm:text-xl">
                    {activeName}
                  </h3>
                  {activeRow.level && activeRow.state !== "gathering" && (
                    <span className="rounded-md bg-brand-600 px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                      {activeRow.level}
                    </span>
                  )}
                  {activeRow.state === "measured" && activeBasis ? (
                    <VerdictBadge verdict={activeBasis.verdict} />
                  ) : (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs font-medium",
                        STATE_STYLE[activeRow.state].text,
                      )}
                    >
                      <span
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          STATE_STYLE[activeRow.state].dot,
                        )}
                        aria-hidden
                      />
                      <span>
                        {t(
                          `assessments:adaptive.profile.state.${activeRow.state}`,
                        )}
                      </span>
                    </span>
                  )}
                </div>

                {activeRow.level && (
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink-muted">
                    <span className="font-medium text-ink">
                      {t(
                        `assessments:adaptive.profile.levelTitle.${activeRow.level}`,
                        { defaultValue: activeRow.level },
                      )}
                    </span>
                    <span aria-hidden className="text-ink-subtle">
                      ·
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck
                        size={12}
                        strokeWidth={1.75}
                        className="shrink-0 text-emerald-600"
                        aria-hidden
                      />
                      <span>
                        {t(
                          `assessments:adaptive.profile.evidence.${confidenceStep(activeRow.confidence)}`,
                        )}
                        {activeSource && activeRow.measuredAt
                          ? ` · ${t("assessments:adaptive.profile.measuredBy", {
                              source: activeSource,
                              date: formatDate(activeRow.measuredAt),
                            })}`
                          : ""}
                      </span>
                    </span>
                  </p>
                )}
              </div>
            </div>

            {/* Quiet outline practice button */}
            {activeRow.level &&
              activePracticeTo &&
              activePracticeLabelKey &&
              (() => {
                const selfStudyState = selfStudyBySkill.get(activeRow.skill);
                if (
                  selfStudyState?.available &&
                  onStartPractice &&
                  (activeRow.skill === "Grammar" ||
                    activeRow.skill === "Vocabulary" ||
                    activeRow.skill === "Reading")
                ) {
                  const targetSkill = activeRow.skill;
                  const busy = startingSkill === targetSkill;
                  return (
                    <button
                      type="button"
                      disabled={Boolean(startingSkill)}
                      onClick={() => onStartPractice(targetSkill)}
                      className="group inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-surface-muted hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    >
                      <span>{t(activePracticeLabelKey)}</span>
                      <ArrowRight
                        size={13}
                        strokeWidth={1.75}
                        className={cn(
                          "transition-transform duration-150 group-hover:translate-x-0.5",
                          busy && "animate-pulse",
                        )}
                        aria-hidden
                      />
                    </button>
                  );
                }
                return (
                  <Link
                    to={activePracticeTo}
                    className="group inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-surface-muted hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t(activePracticeLabelKey)}</span>
                    <ArrowRight
                      size={13}
                      strokeWidth={1.75}
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                );
              })()}
          </div>

          {activeRow.level ? (
            <div className="space-y-4">
              {/* Compact 1-line Self-Study Progress Strip (hidden when 0/20 untouched) */}
              {showCompactPractice &&
                activeSelfStudy?.levelProgress &&
                selfStudyVisual && (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-muted/35 px-3.5 py-2.5 text-xs">
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-ink">
                      <TrendingUp
                        size={13}
                        strokeWidth={1.75}
                        className={
                          activeSelfStudy.levelProgress.readyForPlacementRetake
                            ? "text-amber-600"
                            : "text-brand-600"
                        }
                        aria-hidden
                      />
                      <span>
                        {t("assessments:adaptive.profile.practisingTag", {
                          level: activeSelfStudy.practiceLevel,
                        })}
                      </span>
                    </span>
                    <div
                      aria-hidden
                      className="h-1.5 min-w-[90px] flex-1 overflow-hidden rounded-full bg-surface"
                    >
                      <div
                        className={cn(
                          "h-full rounded-full transition-all duration-300",
                          selfStudyVisual.tone === "amber"
                            ? "bg-amber-500"
                            : selfStudyVisual.tone === "emerald"
                              ? "bg-emerald-500"
                              : "bg-brand-600",
                        )}
                        style={{
                          width: `${Math.max(selfStudyVisual.percent, selfStudyVisual.percent > 0 ? 6 : 0)}%`,
                        }}
                      />
                    </div>
                    <span className="shrink-0 font-medium text-ink-muted tabular-nums">
                      {t(selfStudyVisual.labelKey, selfStudyVisual.values)}
                    </span>
                  </div>
                )}

              {activeRow.state === "holding" && activeRow.heldLevel && (
                <p className="flex items-start gap-2.5 rounded-xl border-l-[3px] border-l-amber-500 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:items-center">
                  <Clock
                    size={14}
                    strokeWidth={1.75}
                    className="mt-0.5 shrink-0 text-amber-600 sm:mt-0"
                    aria-hidden
                  />
                  <span className="font-medium leading-5">
                    {t("assessments:adaptive.profile.heldNote", {
                      level: activeRow.heldLevel,
                    })}
                  </span>
                </p>
              )}

              {/* Clean 3-row Coaching List */}
              <SkillAssessment
                assessment={activeAssessment}
                basis={activeBasis}
                writing={writing}
              />

              {/* Collapsible Technical Basis Breakdown */}
              <SkillBasisPanel
                basis={activeBasis}
                currentLevel={activeRow.level}
                defaultOpen={false}
              />
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center space-y-4 rounded-xl border border-dashed border-line bg-surface-muted/35 px-6 py-8 text-center">
              <span
                className={cn(
                  "grid size-11 place-items-center rounded-xl",
                  activeTheme.iconBg,
                  activeTheme.iconColor,
                )}
              >
                <Compass size={20} strokeWidth={1.75} aria-hidden />
              </span>
              <div className="mx-auto max-w-md space-y-1.5">
                <p className="text-sm font-semibold text-ink">
                  {activeRow.state === "gathering"
                    ? t("assessments:adaptive.profile.gatheringNote")
                    : t("assessments:adaptive.profile.unmeasuredNote")}
                </p>
                <p className="text-xs leading-5 text-ink-muted">
                  {t("assessments:adaptive.profile.unlockSkillHint")}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs font-medium text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Award
                    size={13}
                    strokeWidth={1.75}
                    className="shrink-0 text-brand-600"
                    aria-hidden
                  />
                  <span>
                    {t("assessments:adaptive.profile.unlockBenefits.cefr")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MessageSquare
                    size={13}
                    strokeWidth={1.75}
                    className="shrink-0 text-sky-600"
                    aria-hidden
                  />
                  <span>
                    {t("assessments:adaptive.profile.unlockBenefits.feedback")}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Target
                    size={13}
                    strokeWidth={1.75}
                    className="shrink-0 text-amber-600"
                    aria-hidden
                  />
                  <span>
                    {t("assessments:adaptive.profile.unlockBenefits.topics")}
                  </span>
                </span>
              </div>

              {activePracticeTo && activePracticeLabelKey && (
                <div className="pt-1">
                  <Link
                    to={activePracticeTo}
                    className="group inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink transition-colors hover:border-brand-300 hover:bg-surface-muted hover:text-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span>{t(activePracticeLabelKey)}</span>
                    <ArrowRight
                      size={13}
                      strokeWidth={1.75}
                      className="transition-transform duration-150 group-hover:translate-x-0.5"
                      aria-hidden
                    />
                  </Link>
                </div>
              )}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
