import { useState } from "react";
import {
  ArrowRight,
  Award,
  BookText,
  ChevronRight,
  Clock,
  Compass,
  Headphones,
  Languages,
  LayoutList,
  MessageSquare,
  Mic,
  PenLine,
  ShieldCheck,
  SpellCheck,
  Target,
  TrendingUp,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "@/shared/i18n";
import { formatDate } from "@/shared/utils/date";
import { cn } from "@/shared/utils/cn";
import {
  levelProgressText,
  type SelfStudySkill,
  type SelfStudySkillState,
} from "@/features/student/self-study/types";
import {
  computeLevelProgressVisual,
  SELF_STUDY_SKILL_THEMES,
} from "@/features/student/self-study/levelProgressVisual";
import {
  confidenceStep,
  SKILL_PRACTICE_ROUTE,
  type SkillRow,
} from "../proficiencyModel";
import { SkillLevelTrack } from "./SkillLevelTrack";
import { SkillRadarChart } from "./SkillRadarChart";
import {
  SkillAssessment,
  SkillBasisPanel,
  VerdictBadge,
} from "./SkillAssessment";
import type {
  ProficiencySkillAssessment,
  ProficiencySkillBasis,
} from "../api/proficiencySummaryApi";

const SKILL_ICONS: Record<string, LucideIcon> = {
  Grammar: SpellCheck,
  Vocabulary: Languages,
  Reading: BookText,
  Listening: Headphones,
  Speaking: Mic,
  Writing: PenLine,
  Pronunciation: Volume2,
};

const SKILL_THEMES: Record<string, { iconBg: string; iconColor: string }> = {
  Grammar: {
    iconBg: "bg-indigo-50/90",
    iconColor: "text-indigo-600",
  },
  Vocabulary: {
    iconBg: "bg-emerald-50/90",
    iconColor: "text-emerald-600",
  },
  Reading: {
    iconBg: "bg-sky-50/90",
    iconColor: "text-sky-600",
  },
  Listening: {
    iconBg: "bg-amber-50/90",
    iconColor: "text-amber-600",
  },
  Speaking: {
    iconBg: "bg-rose-50/90",
    iconColor: "text-rose-600",
  },
  Writing: {
    iconBg: "bg-purple-50/90",
    iconColor: "text-purple-600",
  },
  Pronunciation: {
    iconBg: "bg-teal-50/90",
    iconColor: "text-teal-600",
  },
};

const STATE_STYLE: Record<SkillRow["state"], { dot: string; text: string }> = {
  measured: { dot: "bg-brand-500", text: "text-brand-700" },
  holding: { dot: "bg-amber-500", text: "text-amber-700" },
  gathering: { dot: "bg-sky-400", text: "text-sky-700" },
  unmeasured: { dot: "bg-slate-300", text: "text-slate-400" },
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
 * Tier 3 — Unified Master–Detail 7-Skill Workspace:
 * Scales cleanly from 3 measured skills up to all 7 skills without creating a wall of text.
 * Left column lists all 7 skills (Assessed + Not measured yet) in a scannable overview;
 * Right panel inspects the selected skill in depth (assessment, CEFR basis bar chart, direct practice CTA).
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
  const [viewMode, setViewMode] = useState<"details" | "radar">("details");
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

  const activeTheme = SKILL_THEMES[activeRow.skill] ?? {
    iconBg: "bg-slate-50 border-slate-100",
    iconColor: "text-slate-600",
  };
  const ActiveIcon = SKILL_ICONS[activeRow.skill] ?? BookText;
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
  const activeTrackLabel = activeRow.level
    ? t("assessments:adaptive.profile.trackLabel", {
        skill: activeName,
        level: activeRow.level,
      })
    : t("assessments:adaptive.profile.trackLabelNone", { skill: activeName });

  const renderMasterRow = (row: SkillRow, isOther: boolean) => {
    const Icon = SKILL_ICONS[row.skill] ?? BookText;
    const theme = SKILL_THEMES[row.skill] ?? {
      iconBg: "bg-slate-50 border-slate-100",
      iconColor: "text-slate-600",
    };
    const name = skillName(row.skill);
    const basis = reviewBasis.find((b) => b.skill === row.skill);
    const isSelected = activeRow.skill === row.skill;
    const rowTrackLabel = row.level
      ? t("assessments:adaptive.profile.trackLabel", {
          skill: name,
          level: row.level,
        })
      : t("assessments:adaptive.profile.trackLabelNone", { skill: name });

    return (
      <button
        key={row.skill}
        type="button"
        aria-current={isSelected ? "true" : undefined}
        data-skill-card={row.skill}
        data-skill-state={row.state}
        onClick={() => selectSkill(row.skill)}
        className={cn(
          "group relative flex w-full flex-col gap-2 border-l-[3px] px-3.5 py-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-500/35",
          isSelected
            ? "z-10 border-l-brand-600 bg-white shadow-[0_1px_2px_rgb(8,46,79,0.05)]"
            : isOther
              ? "border-l-transparent bg-transparent hover:bg-sky-50/60"
              : "border-l-transparent bg-transparent hover:bg-white/75",
        )}
      >
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-lg",
                theme.iconBg,
                theme.iconColor,
              )}
            >
              <Icon size={15} strokeWidth={1.75} aria-hidden />
            </span>
            <span
              className={cn(
                "truncate text-[13px]",
                isSelected
                  ? "font-semibold text-slate-950"
                  : "font-medium text-slate-700",
              )}
            >
              {name}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {row.level && row.state !== "gathering" && (
              <span className="rounded-md bg-brand-600 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
                {row.level}
              </span>
            )}
            {row.state === "measured" && basis ? (
              <VerdictBadge verdict={basis.verdict} />
            ) : (
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap",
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
            <ChevronRight
              size={14}
              strokeWidth={1.75}
              className={cn(
                "shrink-0 transition-transform",
                isSelected
                  ? "text-brand-600 translate-x-0.5"
                  : "text-slate-300 group-hover:text-slate-500",
              )}
              aria-hidden
            />
          </div>
        </div>

        {!isOther ? (
          <div className="space-y-1 pl-10.5">
            <SkillLevelTrack level={row.level} label={rowTrackLabel} compact />
            {selfStudyBySkill.get(row.skill)?.available && (
              <p className="text-[11px] font-medium text-slate-500">
                {row.level &&
                row.level !== selfStudyBySkill.get(row.skill)!.practiceLevel
                  ? `${row.level} → ${t(
                      "assessments:adaptive.profile.practisingTag",
                      {
                        level: selfStudyBySkill.get(row.skill)!.practiceLevel,
                      },
                    )}`
                  : t("assessments:adaptive.profile.practisingTag", {
                      level: selfStudyBySkill.get(row.skill)!.practiceLevel,
                    })}
              </p>
            )}
          </div>
        ) : (
          <div className="sr-only">
            <SkillLevelTrack level={row.level} label={rowTrackLabel} compact />
          </div>
        )}
      </button>
    );
  };

  const renderOtherChip = (row: SkillRow) => {
    const Icon = SKILL_ICONS[row.skill] ?? BookText;
    const theme = SKILL_THEMES[row.skill] ?? {
      iconBg: "bg-slate-50",
      iconColor: "text-slate-600",
    };
    const name = skillName(row.skill);
    const isSelected = activeRow.skill === row.skill;
    const rowTrackLabel = row.level
      ? t("assessments:adaptive.profile.trackLabel", {
          skill: name,
          level: row.level,
        })
      : t("assessments:adaptive.profile.trackLabelNone", { skill: name });

    return (
      <button
        key={row.skill}
        type="button"
        aria-current={isSelected ? "true" : undefined}
        data-skill-card={row.skill}
        data-skill-state={row.state}
        onClick={() => selectSkill(row.skill)}
        className={cn(
          "group flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35",
          isSelected
            ? "border-brand-500 bg-white shadow-2xs ring-1 ring-brand-500/25"
            : "border-dashed border-slate-200/90 bg-white/75 hover:border-brand-300 hover:bg-sky-50/55",
        )}
      >
        <span
          className={cn(
            "grid size-7 shrink-0 place-items-center rounded-lg",
            theme.iconBg,
            theme.iconColor,
          )}
        >
          <Icon size={14} strokeWidth={1.75} aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-xs",
              isSelected
                ? "font-bold text-slate-950"
                : "font-medium text-slate-700",
            )}
          >
            {name}
          </span>
          <span
            className={cn(
              "inline-flex items-center gap-1 text-[10px] font-medium leading-tight",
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
            <span className="truncate">
              {t(`assessments:adaptive.profile.state.${row.state}`)}
            </span>
          </span>
        </span>
        <div className="sr-only">
          <SkillLevelTrack level={row.level} label={rowTrackLabel} compact />
        </div>
      </button>
    );
  };

  const assessedCount = allRows.filter(
    (r) => r.state === "measured" || r.state === "holding",
  ).length;
  const remainingCount = Math.max(0, allRows.length - assessedCount);

  return (
    <section aria-labelledby="proficiency-skills" className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-baseline gap-2.5">
            <h2
              id="proficiency-skills"
              className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-slate-950"
            >
              {t("assessments:adaptive.profile.matrixTitle")}
            </h2>
            <span className="text-xs font-medium text-slate-400 tabular-nums">
              ·{" "}
              {t("assessments:adaptive.profile.measuredSkillsCount", {
                measured: assessedCount,
                total: allRows.length,
              })}
            </span>
          </div>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
            {t("assessments:adaptive.profile.matrixHelp")}
          </p>
        </div>

        {/* Clean segmented toggle between 7-skill details and interactive 7-skill Radar */}
        <div
          role="tablist"
          aria-label={t("assessments:adaptive.profile.matrixTitle")}
          data-matrix-view-toggle
          className="inline-flex rounded-xl border border-slate-200/90 bg-white p-1 shadow-2xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "details"}
            data-matrix-view="details"
            onClick={() => setViewMode("details")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35",
              viewMode === "details"
                ? "bg-brand-600 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
            )}
          >
            <LayoutList size={13} aria-hidden />
            <span>{t("assessments:adaptive.profile.matrixViewDetails")}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "radar"}
            data-matrix-view="radar"
            onClick={() => setViewMode("radar")}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35",
              viewMode === "radar"
                ? "bg-brand-600 text-white shadow-2xs"
                : "text-slate-600 hover:bg-slate-50 hover:text-slate-900",
            )}
          >
            <Compass size={13} aria-hidden />
            <span>{t("assessments:adaptive.profile.matrixViewRadar")}</span>
          </button>
        </div>
      </div>

      {viewMode === "radar" ? (
        <div className="rounded-2xl border border-slate-900/[0.08] bg-white p-5 sm:p-6 shadow-[0_1px_2px_rgb(8,46,79,0.03)]">
          <div className="grid gap-6 md:grid-cols-12 md:items-center">
            <div className="md:col-span-7 flex justify-center">
              <SkillRadarChart
                rows={allRows}
                selfStudySkills={selfStudySkills}
                selectedSkill={activeRow.skill}
                onSelectSkill={(skill) => {
                  selectSkill(skill);
                  setViewMode("details");
                }}
                tone="light"
                size="large"
                className="w-full"
              />
            </div>
            <div className="md:col-span-5 space-y-2">
              {allRows.map((row) => {
                const Icon = SKILL_ICONS[row.skill] ?? BookText;
                const theme = SKILL_THEMES[row.skill] ?? {
                  iconBg: "bg-slate-50",
                  iconColor: "text-slate-600",
                };
                const ss = selfStudyBySkill.get(row.skill);
                return (
                  <button
                    key={row.skill}
                    type="button"
                    onClick={() => {
                      selectSkill(row.skill);
                      setViewMode("details");
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5 text-left text-xs transition-colors hover:border-brand-300 hover:bg-sky-50/50"
                  >
                    <span className="flex items-center gap-2.5 font-semibold text-slate-800 min-w-0">
                      <span
                        className={cn(
                          "grid size-7 shrink-0 place-items-center rounded-lg",
                          theme.iconBg,
                          theme.iconColor,
                        )}
                      >
                        <Icon size={14} aria-hidden />
                      </span>
                      <span className="truncate">{skillName(row.skill)}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {row.level ? (
                        <span className="rounded-md bg-brand-600 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                          {row.level}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {t(`assessments:adaptive.profile.state.${row.state}`)}
                        </span>
                      )}
                      {ss?.available && ss.practiceLevel !== row.level && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200/80 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                          <span aria-hidden>→</span>
                          <span>
                            {t("assessments:adaptive.profile.practisingTag", {
                              level: ss.practiceLevel,
                            })}
                          </span>
                        </span>
                      )}
                      <ChevronRight
                        size={14}
                        className="text-slate-400"
                        aria-hidden
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Single Unified Split-Pane Card: crisp hairline border, compact balanced height */
        <div className="grid lg:grid-cols-12 lg:min-h-[430px] rounded-2xl border border-slate-900/[0.08] bg-white shadow-[0_1px_2px_rgb(8,46,79,0.03)] overflow-hidden">
          {/* Left Master List: Assessed rows + compact 2x2 unmeasured chip grid + coverage footer */}
          <div className="lg:col-span-4 flex flex-col justify-between bg-slate-50/75 border-b lg:border-b-0 lg:border-r border-slate-100">
            <div>
              {measuredRows.length > 0 && (
                <div>
                  <div className="flex items-center justify-between px-4 py-2 border-b border-slate-200/50">
                    <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                      {t("assessments:adaptive.profile.measuredGroup")}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                      {measuredRows.length}
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200/45">
                    {measuredRows.map((row) => renderMasterRow(row, false))}
                  </div>
                </div>
              )}

              {otherRows.length > 0 && (
                <div data-other-skills>
                  <div className="flex items-center justify-between px-4 py-2 border-y border-dashed border-slate-200/80">
                    <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-slate-400">
                      {t("assessments:adaptive.profile.unmeasuredGroup")}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                      {otherRows.length}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 p-2.5">
                    {otherRows.map((row) => renderOtherChip(row))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-auto border-t border-slate-200/60 bg-slate-50/90 px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-500">
                  {t("assessments:adaptive.profile.matrixCoverageTitle")}
                </span>
                <span className="font-semibold text-slate-800 tabular-nums">
                  {assessedCount}/{allRows.length}
                </span>
              </div>
              <div className="flex items-center gap-1" aria-hidden>
                {allRows.map((row) => (
                  <span
                    key={row.skill}
                    className={cn(
                      "h-1.5 flex-1 rounded-full transition-colors",
                      row.state === "measured" || row.state === "holding"
                        ? "bg-brand-600"
                        : row.state === "gathering"
                          ? "bg-sky-300"
                          : "bg-slate-200/90",
                    )}
                  />
                ))}
              </div>
              <p className="text-[11px] leading-4 text-slate-400">
                {remainingCount > 0
                  ? t("assessments:adaptive.profile.matrixCoverageHint", {
                      count: remainingCount,
                    })
                  : t("assessments:adaptive.profile.matrixCoverageComplete")}
              </p>
            </div>
          </div>

          {/* Right Detail Inspector: Full breakdown seamlessly fills pane height */}
          <article
            key={activeRow.skill}
            data-skill-detail={activeRow.skill}
            className="lg:col-span-8 flex flex-col justify-between bg-white p-6 space-y-5"
          >
            {/* Detail Header */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3.5 min-w-0">
                <span
                  className={cn(
                    "grid size-11 shrink-0 place-items-center rounded-xl",
                    activeTheme.iconBg,
                    activeTheme.iconColor,
                  )}
                >
                  <ActiveIcon size={20} strokeWidth={1.75} aria-hidden />
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-lg sm:text-xl font-bold tracking-[-0.02em] text-slate-950">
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
                    <p className="text-xs font-medium text-slate-400">
                      {t(
                        `assessments:adaptive.profile.levelTitle.${activeRow.level}`,
                        { defaultValue: activeRow.level },
                      )}
                    </p>
                  )}
                </div>
              </div>

              {/* Only show header CTA for measured skills; unmeasured skills have a single centered CTA below */}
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
                        className="group inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700 active:scale-[0.985] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35 disabled:opacity-60"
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
                      className="group inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-brand-300 hover:text-brand-700 active:scale-[0.985] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/35"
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

            {/* Detail Body — 3 clean visual zones instead of 7 stacked borders */}
            {activeRow.level ? (
              <div className="flex-1 space-y-4">
                {/* Zone 1: Side-by-side Assessed Level vs Self-Study Progress */}
                {(() => {
                  const selfStudyState = selfStudyBySkill.get(activeRow.skill);
                  const hasPractice = Boolean(
                    selfStudyState?.available && selfStudyState.levelProgress,
                  );
                  const visual = hasPractice
                    ? computeLevelProgressVisual(selfStudyState!.levelProgress!)
                    : null;
                  const skillTheme = hasPractice
                    ? SELF_STUDY_SKILL_THEMES[
                        selfStudyState!.skill as SelfStudySkill
                      ]
                    : null;
                  const barFill =
                    visual?.tone === "amber"
                      ? "bg-amber-500"
                      : visual?.tone === "emerald"
                        ? "bg-emerald-500"
                        : (skillTheme?.barFill ?? "bg-brand-600");
                  const isRetakeReady = Boolean(
                    selfStudyState?.levelProgress?.readyForPlacementRetake,
                  );

                  return (
                    <div
                      className={cn(
                        "grid gap-3",
                        hasPractice ? "md:grid-cols-2" : "grid-cols-1",
                      )}
                    >
                      {/* Left tile: Assessed placement level + evidence date */}
                      <div className="flex flex-col justify-between gap-2.5 rounded-xl border border-slate-200/75 bg-slate-50/55 p-3.5">
                        <div className="space-y-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                            {t(
                              "assessments:adaptive.profile.assessedLevelLabel",
                            )}
                          </p>
                          <SkillLevelTrack
                            level={activeRow.level}
                            label={activeTrackLabel}
                            announce={false}
                          />
                        </div>

                        <div className="flex items-center gap-1.5 pt-1 text-[11px] text-slate-500 min-w-0">
                          <ShieldCheck
                            size={13}
                            strokeWidth={1.75}
                            className="shrink-0 text-emerald-600"
                            aria-hidden
                          />
                          <span className="truncate font-medium">
                            {t(
                              `assessments:adaptive.profile.evidence.${confidenceStep(activeRow.confidence)}`,
                            )}
                            {activeSource && activeRow.measuredAt
                              ? ` · ${t(
                                  "assessments:adaptive.profile.measuredBy",
                                  {
                                    source: activeSource,
                                    date: formatDate(activeRow.measuredAt),
                                  },
                                )}`
                              : ""}
                          </span>
                        </div>
                      </div>

                      {/* Right tile: Independent self-study level progress */}
                      {hasPractice &&
                        selfStudyState?.levelProgress &&
                        visual && (
                          <div
                            className={cn(
                              "flex flex-col justify-between gap-2 rounded-xl border p-3.5 text-xs",
                              isRetakeReady
                                ? "border-amber-200/90 bg-amber-50/60 text-amber-950"
                                : "border-sky-200/70 bg-sky-50/45 text-slate-700",
                            )}
                          >
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-900">
                                  <TrendingUp
                                    size={13}
                                    strokeWidth={1.75}
                                    className={
                                      isRetakeReady
                                        ? "shrink-0 text-amber-600"
                                        : "shrink-0 text-brand-600"
                                    }
                                    aria-hidden
                                  />
                                  <span>
                                    {t(
                                      "assessments:adaptive.profile.practiceProgressTitle",
                                    )}
                                  </span>
                                </span>
                                <span
                                  className={cn(
                                    "rounded-full border px-2 py-0.5 text-[11px] font-bold tabular-nums",
                                    skillTheme
                                      ? cn(
                                          skillTheme.badgeBg,
                                          skillTheme.badgeText,
                                        )
                                      : "border-brand-200 bg-white text-brand-800",
                                  )}
                                >
                                  {t(
                                    "assessments:adaptive.profile.practisingTag",
                                    {
                                      level: selfStudyState.practiceLevel,
                                    },
                                  )}
                                </span>
                              </div>

                              <div
                                aria-hidden
                                className="h-1.5 w-full overflow-hidden rounded-full bg-white/90 border border-slate-200/50"
                              >
                                <div
                                  className={cn(
                                    "h-full rounded-full transition-all duration-300",
                                    barFill,
                                  )}
                                  style={{
                                    width: `${Math.max(visual.percent, visual.percent > 0 ? 6 : 0)}%`,
                                  }}
                                />
                              </div>

                              <p className="text-[11px] leading-4 text-slate-600">
                                {levelProgressText(
                                  selfStudyState.levelProgress,
                                  (key, options) => t(key, options),
                                )}
                              </p>
                            </div>

                            <p
                              className={cn(
                                "text-[11px] font-semibold tabular-nums",
                                isRetakeReady
                                  ? "text-amber-800"
                                  : "text-brand-700",
                              )}
                            >
                              {t(visual.labelKey, visual.values)}
                            </p>
                          </div>
                        )}
                    </div>
                  );
                })()}

                {activeRow.state === "holding" && activeRow.heldLevel && (
                  <p className="flex items-start sm:items-center gap-2.5 rounded-xl border-l-[3px] border-l-amber-400 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-950">
                    <Clock
                      size={14}
                      strokeWidth={1.75}
                      className="mt-0.5 sm:mt-0 shrink-0 text-amber-600"
                      aria-hidden
                    />
                    <span className="font-medium leading-5">
                      {t("assessments:adaptive.profile.heldNote", {
                        level: activeRow.heldLevel,
                      })}
                    </span>
                  </p>
                )}

                {/* Zone 2: Unified flat editorial assessment */}
                <SkillAssessment
                  assessment={activeAssessment}
                  basis={activeBasis}
                  writing={writing}
                />

                {/* Zone 3: Collapsible technical evidence breakdown */}
                <SkillBasisPanel
                  basis={activeBasis}
                  currentLevel={activeRow.level}
                  defaultOpen={false}
                />
              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center rounded-xl bg-slate-50/70 px-6 py-8 text-center space-y-5">
                <span
                  className={cn(
                    "grid size-12 place-items-center rounded-xl",
                    activeTheme.iconBg,
                    activeTheme.iconColor,
                  )}
                >
                  <Compass size={20} strokeWidth={1.75} aria-hidden />
                </span>
                <div className="space-y-1.5 max-w-md mx-auto">
                  <p className="text-sm font-semibold text-slate-900">
                    {activeRow.state === "gathering"
                      ? t("assessments:adaptive.profile.gatheringNote")
                      : t("assessments:adaptive.profile.unmeasuredNote")}
                  </p>
                  <p className="text-xs leading-5 text-slate-500">
                    {t("assessments:adaptive.profile.unlockSkillHint")}
                  </p>
                </div>

                <div className="grid w-full max-w-lg grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="flex items-center justify-center gap-2 rounded-lg bg-white px-3 py-2.5 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgb(8,46,79,0.04)]">
                    <Award
                      size={14}
                      strokeWidth={1.75}
                      className="shrink-0 text-brand-600"
                      aria-hidden
                    />
                    <span>
                      {t("assessments:adaptive.profile.unlockBenefits.cefr")}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-2 rounded-lg bg-white px-3 py-2.5 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgb(8,46,79,0.04)]">
                    <MessageSquare
                      size={14}
                      strokeWidth={1.75}
                      className="shrink-0 text-sky-600"
                      aria-hidden
                    />
                    <span>
                      {t(
                        "assessments:adaptive.profile.unlockBenefits.feedback",
                      )}
                    </span>
                  </div>
                  <div className="flex items-center justify-center gap-2 rounded-lg bg-white px-3 py-2.5 text-xs font-medium text-slate-600 shadow-[0_1px_2px_rgb(8,46,79,0.04)]">
                    <Target
                      size={14}
                      strokeWidth={1.75}
                      className="shrink-0 text-amber-600"
                      aria-hidden
                    />
                    <span>
                      {t("assessments:adaptive.profile.unlockBenefits.topics")}
                    </span>
                  </div>
                </div>

                {activePracticeTo && activePracticeLabelKey && (
                  <div className="pt-0.5">
                    <Link
                      to={activePracticeTo}
                      className="group inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-5 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-brand-700 active:scale-[0.985] transition-all"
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
      )}
    </section>
  );
}
